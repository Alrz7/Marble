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
		ip := realip.FromRequest(r)
		mu.Lock()

		if _, found := clients[ip]; !found {
			clients[ip] = &client{limiter: rate.NewLimiter(2, 4)}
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
