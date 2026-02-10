import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { dbUrl } from "./constants";
import * as schema from "./schema";

declare global {
	var db: PostgresJsDatabase<typeof schema> | undefined;
}

export let db: PostgresJsDatabase<typeof schema>;
if (process.env.BUILDING === "true") {
	const createRecursiveProxy = (name: string): any => {
		const target: any = () => {};
		target[Symbol.iterator] = [][Symbol.iterator];
		target[Symbol.toPrimitive] = (hint: string) => (hint === "number" ? 0 : "");

		return new Proxy(target, {
			get(t, prop) {
				if (prop === "then") return undefined;
				if (prop === "on") return () => {};
				if (prop === "as") return () => createRecursiveProxy(`${name}.as()`);

				if (prop === "length") return 0;
				if (prop === Symbol.iterator || prop === Symbol.toPrimitive) {
					return t[prop as keyof typeof t];
				}

				if (typeof prop === "string" && prop in Array.prototype) {
					const val = (Array.prototype as any)[prop];
					return typeof val === "function" ? val.bind([]) : val;
				}

				if (typeof prop === "symbol") {
					return undefined;
				}

				return createRecursiveProxy(`${name}.${String(prop)}`);
			},
			apply(t, thisArg, argArray) {
				console.warn(`Database call attempted during build: ${name}()`);
				return Promise.resolve(createRecursiveProxy(`${name}()`));
			},
			set() {
				return true;
			},
		});
	};
	db = createRecursiveProxy("db");
} else if (process.env.NODE_ENV === "production") {
	db = drizzle(postgres(dbUrl), {
		schema,
	});
} else {
	if (!global.db)
		global.db = drizzle(postgres(dbUrl), {
			schema,
		});

	db = global.db;
}

export { dbUrl };
