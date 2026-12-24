package db

import (
	"context"
	"database/sql"
	"marble/internal/loggy"
	"time"

	_ "github.com/lib/pq"
)

type DbConfig struct {
	Dsn          string `koanf:"dsn"`
	MaxOpenConns int    `koanf:"max-open-conns"`
	MaxIdleConns int    `koanf:"max-idle-conns"`
	MaxIdleTime  string `koanf:"max-idle-time"`
}

func (c *DbConfig) connect() (*sql.DB, error) {
	if c.Dsn == "" {
		return nil, loggy.NewAppErr(loggy.ErrDatabaseUnavailable).SetMessagef("database 'dsn' is not set properly, its [%v]", c.Dsn)
	}

	db, err := sql.Open("postgres", c.Dsn)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(c.MaxOpenConns)
	db.SetMaxIdleConns(c.MaxIdleConns)
	duration, err := time.ParseDuration(c.MaxIdleTime)
	if err != nil {
		return nil, err
	}
	db.SetConnMaxIdleTime(duration)

	ctx, cancle := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancle()

	err = db.PingContext(ctx)
	if err != nil {
		return nil, err
	}

	return db, nil

}
