import * as migration_20261130_221829_initial from "./20261130_221829_initial";
import * as migration_20261130_234406_remove_user_api_keys from "./20261130_234406_remove_user_api_keys";

export const migrations = [
	{
		up: migration_20261130_221829_initial.up,
		down: migration_20261130_221829_initial.down,
		name: "20261130_221829_initial",
	},
	{
		up: migration_20261130_234406_remove_user_api_keys.up,
		down: migration_20261130_234406_remove_user_api_keys.down,
		name: "20261130_234406_remove_user_api_keys",
	},
];
