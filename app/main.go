package app

import (
	"database/sql"
	"flag"
	"marble/app/api"
	"marble/app/users"
	"marble/config"
	"marble/db"
	"marble/internal"
	"marble/internal/loggy"

	"go.uber.org/zap"
)

type Application struct {
	Conf   *config.App
	Api    *api.ApiConfig
	Logger *zap.Logger
	Db     *sql.DB
	Models *db.Models
}

func Main() error {
	var appErr *loggy.AppLog = nil
	app := Setup()
	apiErr := app.Api.Serve()

	if apiErr != nil {
		apiErr = &loggy.AppLog{}
		appErr.SetErr(apiErr)
	}

	loggy.Sync()
	dbErr := app.Db.Close()
	if dbErr != nil {
		if apiErr == nil {
			appErr = &loggy.AppLog{}
		}
		appErr.AddParam("dbErr", dbErr.Error())
	}

	return appErr
}

func Setup() *Application {
	var Config = config.Config{App: &config.App{}, Api: &api.ApiConfig{}, DB: &db.DbConfig{}}
	var App = &Application{Conf: Config.App, Api: Config.Api}

	configPath := flag.String("config", "", "config Dir")
	flag.Parse()

	err := config.Setup(*configPath, &Config)
	App.Api.Env = App.Conf.Env

	switch App.Conf.Env {
	case internal.EnvDevelopment, internal.EnvStaging:
		App.Logger, _ = zap.NewDevelopment(
			zap.AddCaller(),
			zap.AddCallerSkip(1),
		)
	default:
		App.Logger, _ = zap.NewProduction(
			zap.AddCaller(),
			zap.AddCallerSkip(1),
		)
	}
	loggy.Init(App.Logger)

	db, models, err := db.InitModels(Config.DB)
	if err != nil {
		loggy.Get(err).SetMessage("there was an error while trying to setup Database").Fatal()
	}
	if db == nil {
		loggy.NewAppErr(loggy.ErrDbConnection).SetMessage("there was an error while trying to setup Database")
	}
	App.Db = db
	App.Models = models
	loggy.NewAppInfo("database connection pool established").Log()
	users.StartTokenCleanupWorker(db)

	return App
}
