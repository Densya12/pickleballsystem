import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);
const container = process.env.SUPABASE_DB_CONTAINER ?? "supabase_db_PickleBallSystem";
export const sqlLiteral = (value: string) => `'${value.replaceAll("'", "''")}'`;

/** Dummy-account RPC calls through a local Docker database. Used to exercise real concurrent transactions. */
export async function localAdminRpc<T>(email: string, statement: string): Promise<T> {
  if (!/^[a-z0-9._+-]+@example\.com$/i.test(email)) throw new Error("Only dummy example.com accounts are allowed");
  const sql = `begin;
    do $claims$ begin
      perform set_config('request.jwt.claims',jsonb_build_object(
        'sub',(select id from auth.users where email=${sqlLiteral(email)}),
        'email',${sqlLiteral(email)},'role','authenticated','is_anonymous',false)::text,true);
    end $claims$;
    set local role authenticated;
    ${statement};
    commit;`;
  const { stdout } = await exec("docker", ["exec", container, "psql", "-U", "postgres", "-d", "postgres", "-qAt", "-v", "ON_ERROR_STOP=1", "-c", sql]);
  return JSON.parse(stdout.trim().split("\n").at(-1)!);
}
