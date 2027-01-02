import { HARNESS_KINDS, type HarnessKind } from "@crew/provider-harness";
import {
  addAccount,
  listAccounts,
  openSignIn,
  pickAccount,
  removeAccount,
  replaceKey,
  setDefaultAccount,
  signInCommand,
  signInState,
} from "../accounts";
import { mustBeAgreed, type Host } from "../host";
import { HttpError, type Route } from "../http";
import { forgetModels, loadProviders, whichBinary } from "../providers";

function kindOf(raw: string | undefined): HarnessKind {
  const kind = HARNESS_KINDS.find((id) => id === raw);
  if (!kind) throw new HttpError(404, `unknown CLI: ${raw}`);
  return kind;
}

function binaryOf(host: Host, kind: HarnessKind): string | null {
  mustBeAgreed(host);
  return whichBinary(loadProviders(host.cwd)[kind].binary?.trim() || kind);
}

/** The list again after a change. What OpenCode offers depends on the account. */
function changed(host: Host) {
  forgetModels();
  return listAccounts(host.home);
}

async function withSignIns(host: Host) {
  const list = listAccounts(host.home);
  const kinds = HARNESS_KINDS.map(async (kind) => {
    const bin = binaryOf(host, kind);
    const accounts = await Promise.all(
      list[kind].accounts.map(async (row) => ({
        ...row,
        ...(await signInState(host.home, kind, bin, pickAccount(host.home, kind, row.id))),
      })),
    );
    return [kind, { ...list[kind], accounts }];
  });
  return Object.fromEntries(await Promise.all(kinds));
}

/** Accounts of the CLIs (ADR-0073). Keys go in and never come out. */
export const accountRoutes: Route[] = [
  { method: "GET", path: "/api/accounts", handler: ({ host }) => withSignIns(host) },
  {
    method: "POST",
    path: "/api/accounts/:cli",
    handler: ({ host, params, body }) => {
      addAccount(host.home, kindOf(params.cli), {
        name: String(body.name ?? ""),
        kind: body.kind === "key" ? "key" : "login",
        key: String(body.key ?? ""),
        vendor: String(body.vendor ?? ""),
      });
      return changed(host);
    },
  },
  {
    method: "PATCH",
    path: "/api/accounts/:cli/:id",
    handler: ({ host, params, body }) => {
      const kind = kindOf(params.cli);
      if (body.key !== undefined) replaceKey(host.home, kind, params.id!, String(body.key));
      if (body.default === true) setDefaultAccount(host.home, kind, params.id!);
      return changed(host);
    },
  },
  {
    method: "DELETE",
    path: "/api/accounts/:cli/:id",
    handler: ({ host, params }) => {
      const kind = kindOf(params.cli);
      const users = host.workspace
        .listBots()
        .filter((bot) => bot.harness === kind && bot.harnessAccount === params.id)
        .map((bot) => bot.name);
      if (users.length) throw new HttpError(409, `Used by ${users.join(", ")}. Choose another account there first.`);
      removeAccount(host.home, kind, params.id!);
      return changed(host);
    },
  },
  {
    method: "POST",
    path: "/api/accounts/:cli/:id/sign-in",
    handler: ({ host, params }) => {
      const kind = kindOf(params.cli);
      const bin = binaryOf(host, kind);
      if (!bin) throw new HttpError(400, "This CLI is not installed.");
      const account = pickAccount(host.home, kind, params.id);
      return { opened: openSignIn(kind, bin, account), command: signInCommand(kind, bin, account) };
    },
  },
];
