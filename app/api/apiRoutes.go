package api

import (
	"io/fs"
	"marble/app/active"
	web "marble/client"
	"marble/internal/loggy"
	"net/http"
	"strings"

	"github.com/julienschmidt/httprouter"
)

func (api *ApiConfig) routes() (http.Handler, error) {
	router := httprouter.New()

	webFS, err := fs.Sub(web.WebFs, "marble-web/dist")
	if err != nil {
		return nil, err
	}

	router.NotFound = spaHandler(webFS)

	router.GET("/", func(w http.ResponseWriter, r *http.Request, _ httprouter.Params) {
		spaHandler(webFS).ServeHTTP(w, r)
	})

	router.HandlerFunc(http.MethodPost, "/auth/signup", api.HandleSignUp)
	router.HandlerFunc(http.MethodPost, "/auth/login", api.handleSignIn)
	router.HandlerFunc(http.MethodPost, "/auth/refresh", api.HandleRefreshTokens)
	// router.HandlerFunc(http.MethodPut, "/auth/activate", api.HandleActiveUser)
	router.HandlerFunc(http.MethodPatch, "/account/update", api.HandleUserUpdate)
	router.HandlerFunc(http.MethodDelete, "/account/delete", api.HandleDeleteAccount)
	router.HandlerFunc(http.MethodGet, "/actv", api.HandleWebSocket)

	return api.recoverPanic(api.cors(api.rateLimit(router))), nil
}

func (api *ApiConfig) HandleHome(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path != "/" {
		api.notFoundResponse(w, r)
		return
	}
	api.HealthStatus(w, r)
	// w.Write([]byte("-Marble-"))
}

func spaHandler(fsys fs.FS) http.Handler {
	fileServer := http.FileServer(http.FS(fsys))

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		path := strings.TrimPrefix(r.URL.Path, "/")

		if path != "" {
			if _, err := fs.Stat(fsys, path); err == nil {
				fileServer.ServeHTTP(w, r)
				return
			}
		}

		http.ServeFileFS(w, r, fsys, "index.html")
	})
}

func (api *ApiConfig) HealthStatus(w http.ResponseWriter, r *http.Request) {
	stat := envelope{
		"status": "available",
	}
	err := api.writeJSON(w, http.StatusOK, stat, nil)
	if err != nil {
		api.serverErrorResponse(w, r, loggy.Get(err).SetReason(loggy.ErrInternalServer))
	}
}

func (api *ApiConfig) HandleWebSocket(w http.ResponseWriter, r *http.Request) {
	active.WebSocket(w, r)
}

// func (api *ApiConfig) HandleActiveUser(w http.ResponseWriter, r *http.Request) {
// }
