package active

import (
	"context"
	"encoding/json"
	"marble/internal"
	"marble/internal/loggy"
	"net/http"
	"time"

	"github.com/gorilla/websocket"
)

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool { return true }, // Allow all origins for development
}

func WebSocket(w http.ResponseWriter, r *http.Request) {
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		loggy.Get(err).SetMessage("Upgrade failed").Panic()
		return
	}

	defer func() {
		err = conn.Close()
		if err != nil {
			loggy.NewAppErr(err.Error()).Panic()
		}
		DeleteUserOf(conn)
	}()

	conn.SetReadLimit(4096)

	err = HndlAuthorizeConnection(conn)
	if err != nil {
		loggy.Get(err).SetMessage("failed to authorize connection").Log()
		return
	}
	for {
		_, message, err := conn.ReadMessage()
		if err != nil {
			break
		}

		user, err := GetUserOf(conn)
		if user == nil {
			if err != nil {
				actServerErrorResponse(conn, err)
			} else {
				actErrorResponse(conn, internal.ActUserNotFound, "user was not found!")
			}
			break
		}
		ctx, cancel := context.WithCancel(context.Background()) // or maybe r.Context ?!!!
		var req = Request{
			ctx:    ctx,
			cancel: cancel,
			conn:   conn,
			user:   user,
		}
		if err := json.Unmarshal(message, &req); err != nil {
			loggy.Get(err).SetMessage("Invalid JSON from client").Log()
			continue
		}
		manageHandler(&req)
	}
}

func manageHandler(Request *Request) {
	defer Request.cancel()
	Handlers := map[RequestChannel]Handler{
		"sessions":   HndlSessions,
		"messages":   HndlMessages,
		"searchUser": HndlSearchUser,
	}
	Handler, ok := Handlers[Request.Channel]
	if !ok {
		//any errors or anything else
		return
	}

	if Request.user.CurrentToken.Expiry.Compare(time.Now()) != 1 {
		actErrorResponse(Request.conn, loggy.ErrExpiredToken, "Active Toknen Expired")
		return
	}

	Handler(Request)
}
