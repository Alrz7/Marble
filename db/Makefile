migrate = migrate -path=./migrations -database=$(MARBLE_DB_DSN)

migrateUpAll:
		$(migrate) up

migrateUp1:
		$(migrate) up 1

migrateDownAll:
		$(migrate) down

migrateDown1:
		$(migrate) down 1
