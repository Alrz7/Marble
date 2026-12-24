package config

import (
	"errors"
	"os"
	"strings"

	"github.com/knadh/koanf/parsers/dotenv"
	"github.com/knadh/koanf/parsers/yaml"
	"github.com/knadh/koanf/providers/env/v2"
	"github.com/knadh/koanf/providers/file"
	"github.com/knadh/koanf/v2"
)

var K = koanf.New(".")

func transformEnvKey(key string) string {
	key = strings.TrimPrefix(key, "MARBLE_")
	key = strings.ToLower(strings.ReplaceAll(key, "_", "."))

	replacer := strings.NewReplacer(
		"api.jwtsecret", "api.jwtSecret",
		"api.mailer.smtp.host", "api.mailer.smtp-host",
		"api.mailer.smtp.port", "api.mailer.smtp-port",
		"api.mailer.smtp.username", "api.mailer.smtp-username",
		"api.mailer.smtp.password", "api.mailer.smtp-password",
		"api.mailer.smtp.sender", "api.mailer.smtp-sender",
		"db.max.open.conns", "db.max-open-conns",
		"db.max.idle.conns", "db.max-idle-conns",
		"db.max.idle.time", "db.max-idle-time",
	)

	return replacer.Replace(key)
}

func Setup(configPath string, appConfig *Config) error {
	K = koanf.New(".")

	if configPath != "" {
		if err := K.Load(file.Provider(configPath), yaml.Parser()); err != nil {
			return err
		}
	}

	err := K.Load(
		file.Provider(".env"),
		dotenv.ParserEnv("MARBLE_", ".", transformEnvKey),
	)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}

	err = K.Load(env.Provider(".", env.Opt{
		Prefix: "MARBLE_",
		TransformFunc: func(key, value string) (string, any) {
			return transformEnvKey(key), value
		},
	}), nil)
	if err != nil {
		return err
	}

	return K.Unmarshal("", appConfig)
}
