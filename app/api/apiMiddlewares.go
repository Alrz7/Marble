package api

import (
	"marble/internal/loggy"
	"net/http"
	"sync"
	"time"

	"github.com/tomasen/realip"
	"golang.org/x/time/rate"
)

// TODO: add recoverPanic middleware

//----->

type client struct {
	limiter  *rate.Limiter
	lastSeen time.Time
}

type limit struct {
	limiter *rate.Limiter
	timeout time.Duration
	ticker  *time.Ticker
}

func (api ApiConfig) rateLimit(next http.Handler) http.Handler {
	if !api.Limiter.Enabled {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			next.ServeHTTP(w, r)
		})
	}

	rps, burst := api.Limiter.Rps, api.Limiter.Burst
	if rps <= 0 {
		rps = 2
	}
	if burst <= 0 {
		burst = 4
	}

	var (
		mu      *sync.RWMutex = &sync.RWMutex{}
		clients               = make(map[string]*client)
	)

	go func() {
		for {
			time.Sleep(time.Minute)
			mu.Lock()

			for ip, client := range clients {
				if time.Since(client.lastSeen) > 3*time.Minute {
					delete(clients, ip)
				}
			}

			mu.Unlock()
		}
	}()

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Static app files must not spend the API rate-limit budget, otherwise
		// the wasm/font requests get a 429 JSON body and the client fails to boot.
		if r.Method == http.MethodGet || r.Method == http.MethodHead {
			if r.URL.Path != "/actv" {
				next.ServeHTTP(w, r)
				return
			}
		}

		ip := realip.FromRequest(r)
		mu.Lock()

		if _, found := clients[ip]; !found {
			clients[ip] = &client{limiter: rate.NewLimiter(rate.Limit(rps), burst)}
		}

		clients[ip].lastSeen = time.Now()

		if !clients[ip].limiter.Allow() {
			mu.Unlock()
			api.rateLimitExceededResponse(w, r)
			return
		}

		mu.Unlock()
		next.ServeHTTP(w, r)
	})
}

func (api *ApiConfig) cors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Origin") != "" {
			w.Header().Set("Access-Control-Allow-Origin", "*")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
			w.Header().Set("Access-Control-Max-Age", "600")
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (api *ApiConfig) recoverPanic(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			pv := recover()
			if pv != nil {
				w.Header().Set("Connection", "close")
				api.serverErrorResponse(w, r, loggy.NewAppErr("panicRecoeryFailed").SetMessagef("%v", pv))
			}
		}()
		next.ServeHTTP(w, r)
	})
}
