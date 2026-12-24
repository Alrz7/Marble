package config

import (
	"marble/app/api"
	"marble/db"
)

type Config struct {
	App *App           `koanf:"app"`
	Api *api.ApiConfig `koanf:"api"`
	DB  *db.DbConfig   `koanf:"db"`
}

type App struct {
	Version string `koanf:"version"`
	Env     string `koanf:"env"`
}
