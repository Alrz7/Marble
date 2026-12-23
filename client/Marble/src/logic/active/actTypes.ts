import { Notification, Token } from "@internal/intrCmnTypes";

export type Request = {
  status: MessageStatus;
  channel: string;
  token?: Token;
  headers?: Record<string, string>;
  notif?: Notification | null;
  body?: any;
};

export type Handler = (request: Request) => void;
export type Handlers = Record<string, Handler>;

export enum MessageStatus {
  Pending = 0,
  Request = 1,
  Success = 2,
  Error = 3,
  Warning = 4,
  Canceled = 5,
  Timeout = 6,
  Rejected = 7,
  Approved = 8,
  Retry = 9,
}
