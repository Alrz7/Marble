package active

import (
	"context"
	"marble/app/users"

	"github.com/gorilla/websocket"
)

type RequestChannel = string
type RequestStatus = int
type RequestHeaders = map[string]string
type RequestBody = string

const (
	StatusPending RequestStatus = iota
	StatusRequest
	StatusSuccess
	StatusError
	StatusWarning
	StatusCanceled
	StatusTimeout
	StatusRejected
	StatusApproved
	StatusRetry
	StatusTokenExpired
)

type Request struct {
	ctx     context.Context
	cancel  context.CancelFunc
	conn    *websocket.Conn
	user    *ActvUser
	Status  RequestStatus  `json:"status"`
	Token   users.Token    `json:"token"`
	Channel RequestChannel `json:"channel"`
	Headers RequestHeaders `json:"headers"`
	Notif   *Notification  `json:"notif"`
	Body    RequestBody    `json:"body"`
}

type Handler func(*Request)

// ------------------------------------------
type Notification struct {
	Type         string `json:"type"`
	Key          string `json:"key"`
	Message      string `json:"message"`
	ShouldRender bool   `json:"shouldRender"`
}
