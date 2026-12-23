package users

import (
	"marble/enc/pgp"
	"marble/internal"
	"slices"
	"time"
)

type User struct {
	Id             internal.UserId
	DisplayId      string
	UserName       string
	Email          string
	SessionLastSeq int
	ProfileAvatar  string
	IsActive       bool
	PgpProfile     pgp.Profile
}

type UserModel struct {
	Db internal.DBTX
}

type UsersConfig struct {
	Props []internal.UserProperties `koanf:"properties"`
}

func (uc *UsersConfig) HasProperty(prop internal.UserProperties) bool {
	return slices.Contains(uc.Props, prop)
}

// --- tokens ---

type TknScope string
type TknType string

type Token struct {
	Id        int64           `json:"-"`
	FamilyId  *int64          `json:"-"`
	Hash      []byte          `json:"-"`
	IsRevoked bool            `json:"-"`
	Plaintext string          `json:"plainText"`
	UserID    internal.UserId `json:"userId"`
	Expiry    time.Time       `json:"expiry"`
	Scope     TknScope        `json:"scope"`
	Type      TknType         `json:"type"`
}

type TokenModel struct {
	Db internal.DBTX
}

const (
	TK_Activation     TknScope = "ActivationToken"
	TK_Authentication TknScope = "AuthenticationToken"
)

const (
	TK_Access  TknType = "AccessToken"
	TK_Refresh TknType = "RefreshToken"
)
