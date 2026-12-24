package api

import (
	"context"
	"marble/app/users"
	"marble/db"
	"marble/enc"
	"marble/internal"
	"marble/internal/helpers"
	"marble/internal/loggy"
	"marble/internal/validator"
	"net/http"
	"time"
)

func (api *ApiConfig) HandleSignUp(w http.ResponseWriter, r *http.Request) {
	var entry struct {
		Name        string `json:"name"`
		DisplayId   string `json:"username"`
		Email       string `json:"email"`
		AuthKey     string `json:"password"`
		PubIdentKey string `json:"pubIdentKey"`
	}

	err := api.readJson(w, r, &entry)
	if err != nil {
		appErr := loggy.Get(err).SetReason(loggy.ErrBadRequest).SetMessage("error while computing request body")
		api.badRequestResponse(w, r, appErr)
		return
	}
	v := validator.New()
	v.Check(len(entry.Name) <= 60, "name", "must not be more than 60 chars long")
	v.Check(len(entry.Name) != 0, "name", "must not be empty")
	v.Check(len(entry.DisplayId) <= 60, "username", "must not be more than 60 chars long")
	v.Check(len(entry.DisplayId) != 0, "username", "must not be empty")
	v.Check(len(entry.Email) <= 150, "email", "must not be more than 150 chars long")
	v.Check(len(entry.Email) != 0, "email", "must not be empty")

	if !v.Valid() {
		err := loggy.NewAppErr(loggy.ErrBadRequest).SetParams(v.Errors)
		api.badRequestResponse(w, r, err)
		return
	}

	needToActive := api.Users.HasProperty(internal.WithActivation)
	newUser, err := users.CreateNewUser(entry.Name, entry.Email, entry.DisplayId, entry.PubIdentKey, needToActive)
	if err != nil {
		api.serverErrorResponse(w, r, loggy.Get(err).SetMessage("error while creating user").SetReason(loggy.ErrInternalServer))
		return
	}

	authKeyHash, err := enc.HashUserAuthKey(entry.AuthKey)
	if err != nil {
		api.serverErrorResponse(w, r, loggy.Get(err).SetMessage("error while creating user").SetReason(loggy.ErrInternalServer))
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), time.Second*15)
	defer cancel()

	subctx, cancel := context.WithTimeout(ctx, time.Second*5)
	err = newUser.Save(subctx, db.AppModels.UserModel, authKeyHash, db.AppModels.ProfileModel)
	cancel()
	if err != nil {
		AppErr := loggy.Get(err)
		switch AppErr.Reason {
		case loggy.ErrDuplicateRecord:
			api.badRequestResponse(w, r, AppErr)
		default:
			api.serverErrorResponse(w, r, AppErr)
		}
		return
	}
	// err = newUser.fakeSave()
	subctx, cancel = context.WithTimeout(ctx, time.Second*5)
	refreshToken, err := newUser.GenRefreshToken(subctx, db.Global, nil)
	cancel()
	if err != nil {
		api.serverErrorResponse(w, r, loggy.Get(err).SetMessage("error while getting new User Refresh Token").SetReason(loggy.ErrInternalServer))
		return
	}

	subctx, cancel = context.WithTimeout(ctx, time.Second*5)
	accessToken, err := newUser.GenAccessToken(subctx, db.AppModels.TokenModel, refreshToken.FamilyId)
	cancel()
	if err != nil {
		api.serverErrorResponse(w, r, loggy.Get(err).SetMessage("error while getting new User Auth Token").SetReason(loggy.ErrInternalServer))
		return
	}

	if needToActive {
		subctx, cancel = context.WithTimeout(ctx, time.Second*5)
		activeToken, err := newUser.GenActiveToken(subctx, db.AppModels.TokenModel)
		cancel()
		if err != nil {
			api.serverErrorResponse(w, r, loggy.Get(err).SetMessage("error while getting new User activation Token").SetReason(loggy.ErrInternalServer))
			return
		}

		if api.MailerConf.Enabled && api.mailer != nil {
			tmpEmail, tmpDisplayId, tmpActiveToken := newUser.Email, newUser.DisplayId, activeToken
			helpers.GoRecoverIfNeeded(api.wg, func() {
				err = api.mailer.Send(tmpEmail, "user_welcome.tmpl", internal.Envelope{"displayId": tmpDisplayId, "activeToken": tmpActiveToken, "activeLink": ""})
				if err != nil {
					loggy.Get(err).SetMessage("an error while sending activation email").Log()
					return
				}
			})
		} else {
			api.serverErrorResponse(w, r, loggy.NewAppErr(loggy.ErrNotImplemented).SetMessage("activation is needed but no activation method is enabled!"))
			return
		}
		response := envelope{
			"active":     false,
			"error":      false,
			"message":    "Welcome to Marble! An activation link has been sent to your email.",
			"id":         newUser.Id,
			"display_id": newUser.DisplayId,
		}
		err = api.writeJSON(w, http.StatusCreated, response, nil)
		if err != nil {
			api.serverErrorResponse(w, r, loggy.Get(err).SetReason(loggy.ErrInternalServer))
			return
		}
		return
	}

	response := envelope{
		"active":       true,
		"error":        false,
		"message":      "user has been Created successfully!",
		"id":           newUser.Id,
		"display_id":   newUser.DisplayId,
		"accessToken":  accessToken,
		"refreshToken": refreshToken,
	}
	err = api.writeJSON(w, http.StatusCreated, response, nil)
	if err != nil {
		api.serverErrorResponse(w, r, loggy.Get(err).SetReason(loggy.ErrInternalServer))
		return
	}
}

func (api *ApiConfig) handleSignIn(w http.ResponseWriter, r *http.Request) {
	var entry struct {
		DisplayId string `json:"username"`
		Password  string `json:"password"`
	}

	err := api.readJson(w, r, &entry)
	if err != nil {
		api.badRequestResponse(w, r, loggy.Get(err).SetReason(loggy.ErrBadRequest).SetMessage("error while computing request body"))
		return
	}

	v := validator.New()
	v.Check(len(entry.DisplayId) <= 60, "username", "must not be more than 60 chars long")
	v.Check(len(entry.DisplayId) != 0, "username", "must not be empty")

	if !v.Valid() {
		err := loggy.NewAppErr(loggy.ErrBadRequest).SetParams(v.Errors)
		api.badRequestResponse(w, r, err)
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), time.Second*15)
	defer cancel()

	subctx, cancel := context.WithTimeout(ctx, time.Second*5)
	existingUser, err := db.AppModels.UserModel.GetByDisplayId(subctx, entry.DisplayId)
	cancel()
	if err != nil {
		AppErr := loggy.Get(err)
		switch AppErr.Reason {
		case loggy.ErrNoRecord:
			api.badRequestResponse(w, r, AppErr)
		default:
			api.serverErrorResponse(w, r, AppErr)
		}
		return
	}

	subctx, cancel = context.WithTimeout(ctx, time.Second*5)
	userExistingAuthHash, err := db.AppModels.UserModel.GetUserAuthHash(subctx, existingUser.Id)
	cancel()
	if err != nil {
		api.serverErrorResponse(w, r, loggy.Get(err))
		return
	}

	isUserValid := enc.CheckAuthHash(entry.Password, userExistingAuthHash)
	if !isUserValid {
		api.badRequestResponse(w, r, loggy.NewAppErr(loggy.ErrValidationFailed).SetMessage("username/password was not valid!"))
		return
	}

	subctx, cancel = context.WithTimeout(ctx, time.Second*5)
	refreshToken, err := existingUser.GenRefreshToken(subctx, db.Global, nil)
	cancel()
	if err != nil {
		api.serverErrorResponse(w, r, loggy.Get(err).SetMessage("error while getting new User Refresh Token").SetReason(loggy.ErrInternalServer))
		return
	}

	subctx, cancel = context.WithTimeout(ctx, time.Second*5)
	accessToken, err := existingUser.GenAccessToken(subctx, db.AppModels.TokenModel, refreshToken.FamilyId)
	cancel()
	if err != nil {
		api.serverErrorResponse(w, r, loggy.Get(err).SetMessage("error while getting new User Auth Token").SetReason(loggy.ErrInternalServer))
		return
	}

	response := envelope{
		"error":        false,
		"message":      "User has Logged successfully!",
		"accessToken":  accessToken,
		"refreshToken": refreshToken,
	}
	err = api.writeJSON(w, http.StatusOK, response, nil)
	if err != nil {
		api.serverErrorResponse(w, r, loggy.Get(err).SetReason(loggy.ErrInternalServer))
	}
}
