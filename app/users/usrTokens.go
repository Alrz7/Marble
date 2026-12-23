package users

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"errors"
	"marble/enc/pgp"
	"marble/internal"
	"marble/internal/loggy"
	"time"
)

func (u *User) NewToken(scope TknScope, Type TknType, exp time.Duration) *Token {
	randTk := rand.Text()
	hashArr := sha256.Sum256([]byte(randTk))
	newToken := Token{
		Plaintext: randTk,
		Hash:      hashArr[:],
		UserID:    u.Id,
		Expiry:    time.Now().Add(exp),
		Scope:     scope,
		Type:      Type,
	}
	return &newToken
}

func (u *User) GenActiveToken(ctx context.Context, md TokenModel) (*Token, error) {
	newToken := u.NewToken(TK_Activation, TK_Access, 3*internal.Day)
	err := md.Insert(ctx, newToken, nil)
	return newToken, err
}

func (u *User) genAuthToken(ctx context.Context, md TokenModel, Type TknType, exp time.Duration, familyId *int64) (*Token, error) {
	newToken := u.NewToken(TK_Authentication, Type, exp)
	err := md.Insert(ctx, newToken, familyId)
	return newToken, err
}

func (u *User) GenAccessToken(ctx context.Context, md TokenModel, familyId *int64) (*Token, error) {
	return u.genAuthToken(ctx, md, TK_Access, 3*time.Hour, familyId)
}

func (u *User) GenRefreshToken(ctx context.Context, db *sql.DB, familyId *int64) (*Token, error) {
	Tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}

	defer Tx.Rollback()
	txModel := TokenModel{Db: Tx}

	token, err := u.genAuthToken(ctx, txModel, TK_Refresh, 36*time.Hour, familyId)
	if err != nil {
		return nil, err
	}
	if familyId == nil {
		err = txModel.UpdateFamilyID(ctx, token.Id, &token.Id)
		if err != nil {
			return nil, err
		}
		token.FamilyId = &token.Id
	}

	if err = Tx.Commit(); err != nil {
		return nil, err
	}

	return token, nil

}

func (m TokenModel) Insert(ctx context.Context, token *Token, familyId *int64) error {
	if token == nil {
		return loggy.NewAppErr(loggy.ErrNoRecord)
	}

	var query string
	var args []any

	query = `
		INSERT INTO tokens (hash, user_id, expiry, scope, type)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id`

	args = []any{
		token.Hash,
		token.UserID,
		token.Expiry,
		token.Scope,
		token.Type,
	}

	if token.Scope == TK_Authentication {

		query = `
		INSERT INTO tokens (family_id, hash, user_id, expiry, scope, type)
		VALUES ($1, $2, $3, $4, $5, $6)
		RETURNING id`

		args = []any{
			familyId,
			token.Hash,
			token.UserID,
			token.Expiry,
			token.Scope,
			token.Type,
		}
	}

	err := m.Db.QueryRowContext(ctx, query, args...).Scan(&token.Id)
	if err != nil {
		pqError, ok := loggy.ParsePqError(err)
		if ok {
			if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
				return loggy.NewAppErr(pqError).
					SetMessage("error while inserting token").
					SetErr(err).
					SetReason(ctx.Err().Error())
			}

			return loggy.NewAppErr(pqError).
				SetMessage("error while inserting token").
				SetErr(err)
		}

		return loggy.EchoWithMessage("error while inserting token", err)
	}

	return nil
}

func (m TokenModel) DeleteAllForUser(
	ctx context.Context,
	userID internal.UserId,
	scope TknScope,
	tkType TknType,
) error {
	query := `
		DELETE FROM tokens
		WHERE scope = $1 AND type = $2 AND user_id = $3`

	_, err := m.Db.ExecContext(ctx, query, scope, tkType, userID)
	if err != nil {
		pqError, ok := loggy.ParsePqError(err)
		if ok {
			if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
				return loggy.NewAppErr(pqError).
					SetMessage("error while deleting user tokens").
					SetErr(err).
					SetReason(ctx.Err().Error())
			}

			return loggy.NewAppErr(pqError).
				SetMessage("error while deleting user tokens").
				SetErr(err)
		}

		return loggy.EchoWithMessage("error while deleting user tokens", err)
	}

	return nil
}

func (m UserModel) GetForToken(
	ctx context.Context,
	tokenScope TknScope,
	tokenType TknType,
	tokenPlaintext string,
) (*User, *Token, error) {
	if tokenPlaintext == "" {
		return nil, nil, loggy.NewAppErr(loggy.ErrNoRecord)
	}

	tokenHash := sha256.Sum256([]byte(tokenPlaintext))
	query := `
		SELECT
			u.id,
			u.email,
			u.name,
			u.display_id,
			u.session_last_seq,
			t.id,
			t.family_id,
			t.is_revoked,
			t.expiry
		FROM users u
		INNER JOIN tokens t
			ON u.id = t.user_id
		WHERE t.hash = $1
			AND t.scope = $2
			AND t.type = $3
			AND t.expiry > $4`

	var user User
	var token Token

	args := []any{
		tokenHash[:],
		tokenScope,
		tokenType,
		time.Now(),
	}

	err := m.Db.QueryRowContext(ctx, query, args...).Scan(
		&user.Id,
		&user.Email,
		&user.UserName,
		&user.DisplayId,
		&user.SessionLastSeq,
		&token.Id,
		&token.FamilyId,
		&token.IsRevoked,
		&token.Expiry,
	)

	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil, loggy.NewAppErr(loggy.ErrNoRecord)
		}

		pqError, ok := loggy.ParsePqError(err)
		if ok {
			if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
				return nil, nil, loggy.NewAppErr(pqError).
					SetMessage("error while fetching user by token").
					SetErr(err).
					SetReason(ctx.Err().Error())
			}

			return nil, nil, loggy.NewAppErr(pqError).
				SetMessage("error while fetching user by token").
				SetErr(err)
		}

		return nil, nil, loggy.EchoWithMessage(
			"error while fetching user by token",
			err,
		)
	}

	pgpModel := pgp.ProfileModel{Db: m.Db}
	pgp_profile, err := pgpModel.Get(ctx, user.Id)
	if err != nil {
		return nil, nil, err
	}
	user.PgpProfile = *pgp_profile

	return &user, &token, nil
}

func (m TokenModel) RevokeByID(ctx context.Context, int64 int64) (int64, error) {
	query := `
		UPDATE tokens
		SET is_revoked = TRUE
		WHERE id = $1 AND is_revoked = FALSE
	`

	res, err := m.Db.ExecContext(ctx, query, int64)
	if err != nil {
		pqError, ok := loggy.ParsePqError(err)
		if ok {
			if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
				return 0, loggy.NewAppErr(pqError).
					SetMessage("error while revoking token").
					SetErr(err).
					SetReason(ctx.Err().Error())
			}

			return 0, loggy.NewAppErr(pqError).
				SetMessage("error while revoking token").
				SetErr(err)
		}

		return 0, loggy.EchoWithMessage("error while revoking token", err)
	}
	effected, err := res.RowsAffected()
	if err != nil {
		return 0, loggy.EchoWithMessage("the sql Driver might not support `RowsAffected()`", err)
	}
	return effected, nil
}

func (m TokenModel) RevokeFamily(ctx context.Context, familyID *int64) error {
	query := `
		UPDATE tokens
		SET is_revoked = TRUE
		WHERE id = $1 OR family_id = $1
	`

	_, err := m.Db.ExecContext(ctx, query, familyID)
	if err != nil {
		pqError, ok := loggy.ParsePqError(err)
		if ok {
			if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
				return loggy.NewAppErr(pqError).
					SetMessage("error while revoking token family").
					SetErr(err).
					SetReason(ctx.Err().Error())
			}

			return loggy.NewAppErr(pqError).
				SetMessage("error while revoking token family").
				SetErr(err)
		}

		return loggy.EchoWithMessage("error while revoking token family", err)
	}

	return nil
}

func StartTokenCleanupWorker(db *sql.DB) {
	ticker := time.NewTicker(24 * time.Hour)
	go func() {
		for range ticker.C {
			ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
			res, err := db.ExecContext(ctx, "DELETE FROM tokens WHERE expiry < NOW()")
			cancel()

			if err != nil {
				loggy.NewAppErrF("[Cleanup Error] Failed to delete expired tokens: %v", err).Log()
			} else {
				rows, _ := res.RowsAffected()
				loggy.NewAppInfof("[Cleanup Success] Deleted %d expired tokens", rows)
			}
		}
	}()
}

func (m TokenModel) UpdateFamilyID(ctx context.Context, int64 int64, familyID *int64) error {
	query := `
		UPDATE tokens
		SET family_id = $1
		WHERE id = $2
	`

	result, err := m.Db.ExecContext(ctx, query, familyID, int64)
	if err != nil {
		pqError, ok := loggy.ParsePqError(err)
		if ok {
			if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
				return loggy.NewAppErr(pqError).
					SetMessage("error while updating token family").
					SetErr(err).
					SetReason(ctx.Err().Error())
			}

			return loggy.NewAppErr(pqError).
				SetMessage("error while updating token family").
				SetErr(err)
		}

		return loggy.EchoWithMessage("error while updating token family", err)
	}

	rows, err := result.RowsAffected()
	if err != nil {
		return loggy.EchoWithMessage("the sql Driver might not support `RowsAffected()`", err)
	}

	if rows == 0 {
		return loggy.NewAppErr(loggy.ErrNoRecord)
	}

	return nil
}
