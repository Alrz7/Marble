package active

import (
	"context"
	"marble/app/users"
	"marble/db"
	"marble/internal"
	"marble/internal/loggy"
)

/*
an Active User can CreateSession by passing the Audience as an address
along with the Session-Starting-message;
CreateSession checks for the betas Profile among the Db and
if Beta was found it creates a new Session;
the detaled tasks like checking for blocked Users and managing
Session&signature verifiers will happen here.
*/
type ActvUser struct {
	*users.User
	CurrentToken *users.Token
	//...
}

/*
GetActiveUser adds the Users to a Online Client Session to
keep it in use for next Requests & tasks
*/
func GetActiveUser(ctx context.Context, userId internal.UserId) (*ActvUser, error) {
	newActiveUser := ActvUser{}
	var err error
	newActiveUser.User, err = db.AppModels.UserModel.Get(ctx, userId)
	if err != nil {
		return nil, err
	}
	return &newActiveUser, nil
}
func GetActiveUserByToken(ctx context.Context, tokenScope users.TknScope, tokenType users.TknType, token users.Token) (*ActvUser, error) {
	newActiveUser := ActvUser{}
	var err error
	user, exToken, err := db.AppModels.UserModel.GetForToken(ctx, tokenScope, tokenType, token.Plaintext)
	if err != nil {
		return nil, err
	} else if exToken.IsRevoked {
		return nil, loggy.NewAppErr(loggy.ErrUnauthorized)
	}

	newActiveUser.User = user
	newActiveUser.CurrentToken = &token
	return &newActiveUser, nil
}
