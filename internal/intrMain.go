package internal

import (
	"context"
	"database/sql"
	"errors"
	"time"
)

type UserId = int32
type SessionId = int64
type Envelope map[string]any

type Audience struct {
	Name          string `json:"name"`
	UserId        UserId `json:"userId"`
	DisplayId     string `json:"displayId"`
	ProfileAvatar string `json:"profileAvatar"`
	ArmedPubKey   string `json:"armedPubKey"`
}
type ClientSession struct {
	SessionId SessionId `json:"sessionId"`
	Seq       int       `json:"seq"`
	Audience  Audience  `json:"audience"`
}

type DBTX interface {
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
	QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error)
	// BeginTx(ctx context.Context, opts *sql.TxOptions) (*sql.Tx, error)
}

type UserProperties string

const (
	// auth err
	ActAuthenticationError = "AuthenticationError"
	ActInvalidTokenError   = "InvalidToken"
	// client err
	ActStatusNotFound            = "NotFound"
	ActStatusMethodNotAllowed    = "MethodNotAllowed"
	ActStatusBadRequest          = "BadRequest"
	ActStatusUnprocessableEntity = "UnprocessableEntity"
	// server err
	ActStatusInternalServerError = "InternalServerError"
	ActUserNotFound              = "UserNotFound"
)

const (
	EnvDevelopment = "Development"
	EnvDebug       = "Debug"
	EnvStaging     = "Staging"
	EnvProduction  = "Production"
)

var (
	ErrRecordNotFound = errors.New("Record Not Found")
)

const (
	WithActivation UserProperties = "withActivation"
	Day                           = 24 * time.Hour
)
