package api

import (
	"context"
	"marble/app/users"
	"marble/db"
	"marble/internal"
	"marble/internal/loggy"
	"net/http"
	"time"
)

func (api *ApiConfig) HandleRefreshTokens(w http.ResponseWriter, r *http.Request) {
	var entry struct {
		UserId       internal.UserId `json:"userId"`
		RefreshToken string          `json:"refreshToken"`
	}
	err := api.readJson(w, r, &entry)
	if err != nil {
		api.badRequestResponse(w, r, loggy.Get(err).SetReason(loggy.ErrBadRequest).SetMessage("error while computing request body"))
		return
	}
	subctx, cancel := context.WithTimeout(r.Context(), time.Second*3)
	defer cancel()

	exUser, exToken, err := db.AppModels.UserModel.GetForToken(subctx, users.TK_Authentication, users.TK_Refresh, entry.RefreshToken)
	if err != nil {
		if loggy.Get(err).Reason == loggy.ErrNoRecord {
			api.errorResponse(w, r, http.StatusUnauthorized, loggy.Get(err).SetMessage("Error while authorizing user info"))
			return
		}

		api.serverErrorResponse(w, r, loggy.Get(err).SetMessage("Error while authorizing user info"))
		return
	}
	if exToken.IsRevoked {
		err = db.AppModels.TokenModel.RevokeFamily(subctx, exToken.FamilyId)
		if err != nil {
			api.serverErrorResponse(w, r, loggy.Get(err).SetMessage("Error while authorizing user info"))
			return
		}

		api.errorResponse(w, r, http.StatusUnauthorized, loggy.NewAppErr(loggy.ErrUnauthorized))
		return
	}

	Tx, err := db.Global.BeginTx(subctx, nil)
	if err != nil {
		api.serverErrorResponse(w, r, loggy.Get(err).SetMessage("error while refreshing user tokens").SetReason(loggy.ErrInternalServer))
		return
	}
	defer Tx.Rollback()
	txModel := users.TokenModel{Db: Tx}

	effected, err := txModel.RevokeByID(subctx, exToken.Id)
	if err != nil {
		api.serverErrorResponse(w, r, loggy.Get(err).SetMessage("error while refreshing user tokens").SetReason(loggy.ErrInternalServer))
		return
	}

	if effected == 0 {
		api.errorResponse(w, r, http.StatusConflict, loggy.NewAppErr(loggy.ErrConflict).SetMessage("there was a conflict while revoking user's token"))
		return
	}

	newRefreshToken, err := exUser.GenRefreshToken(subctx, db.Global, exToken.FamilyId)
	if err != nil {
		api.serverErrorResponse(w, r, loggy.Get(err).SetMessage("error while refreshing user tokens").SetReason(loggy.ErrInternalServer))
		return
	}

	newAccessToken, err := exUser.GenAccessToken(subctx, txModel, exToken.FamilyId)
	if err != nil {
		api.serverErrorResponse(w, r, loggy.Get(err).SetMessage("error while refreshing user tokens").SetReason(loggy.ErrInternalServer))
		return
	}

	if err = Tx.Commit(); err != nil {
		api.serverErrorResponse(w, r, loggy.Get(err).SetMessage("error while refreshing user tokens").SetReason(loggy.ErrInternalServer))
		return
	}

	response := envelope{
		"error":        false,
		"accessToken":  newAccessToken,
		"refreshToken": newRefreshToken,
	}
	err = api.writeJSON(w, http.StatusCreated, response, nil)
	if err != nil {
		api.serverErrorResponse(w, r, loggy.Get(err).SetReason(loggy.ErrInternalServer))
	}
}
