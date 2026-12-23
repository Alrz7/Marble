package api

import (
	"marble/app/active"
	"marble/internal/loggy"
	"net/http"

	"github.com/julienschmidt/httprouter"
)

func (api *ApiConfig) routes() http.Handler {

	router := httprouter.New()

	router.HandlerFunc(http.MethodGet, "/", api.HandleHome)
	router.HandlerFunc(http.MethodPost, "/auth/signup", api.HandleSignUp)
	router.HandlerFunc(http.MethodPost, "/auth/login", api.handleSignIn)
	router.HandlerFunc(http.MethodPost, "/auth/refresh", api.HandleRefreshTokens)
	// router.HandlerFunc(http.MethodPut, "/auth/activate", api.HandleActiveUser)
	router.HandlerFunc(http.MethodPatch, "/account/update", api.HandleUserUpdate)
	router.HandlerFunc(http.MethodDelete, "/account/delete", api.HandleDeleteAccount)
	router.HandlerFunc(http.MethodGet, "/actv", api.HandleWebSocket)

	return api.recoverPanic(api.rateLimit(router))
}

func (api *ApiConfig) HandleHome(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path != "/" {
		api.notFoundResponse(w, r)
		return
	}
	api.HealthStatus(w, r)
	// w.Write([]byte("-Marble-"))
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
