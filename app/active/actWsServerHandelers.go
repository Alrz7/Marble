package active

import (
	"context"
	"encoding/json"
	"marble/app/users"
	"marble/internal"
	"marble/internal/loggy"
	"time"

	"github.com/gorilla/websocket"
)

func HndlAuthorizeConnection(conn *websocket.Conn) error {
	_, msg, err := conn.ReadMessage()
	if err != nil {
		actBadRequestResponse(conn, err)
		return err
	}

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	var req = Request{
		ctx:    ctx,
		cancel: cancel,
	}
	if err := json.Unmarshal(msg, &req); err != nil || req.Token.Plaintext == "" { // need a better compare than this for tokens
		actErrorResponse(conn, internal.ActAuthenticationError, "authentication failed")
		return loggy.EchoWithMessage("authentication failed", err)
	}

	subctx, cancel := context.WithTimeout(req.ctx, time.Second*3)
	defer cancel()

	newActiveUser, err := GetActiveUserByToken(subctx, users.TK_Authentication, users.TK_Access, req.Token)
	if err != nil {
		actErrorResponse(conn, internal.ActUserNotFound, err.Error())
		return err
	}
	newActiveUser.InsertAs(conn)
	resp := Request{
		conn:    conn,
		Channel: "auth",
		Status:  StatusApproved,
		Notif: &Notification{
			Type:         "success",
			Key:          "userAuthorized",
			Message:      "authorization successfull!",
			ShouldRender: false,
		},
	}
	err = resp.sendRequest()
	if err != nil {
		return err
	}
	return nil

}

func (req *Request) sendRequest() error {
	if req.conn == nil {
		return loggy.NewAppErr("Connection was not defined!")
	}
	b, err := json.Marshal(req)
	if err != nil {
		actServerErrorResponse(req.conn, err)
		return err
	}
	err = req.conn.WriteMessage(websocket.TextMessage, b)
	if err != nil {
		return err
	}
	return nil
}
