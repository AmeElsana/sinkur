export type WindowPage = { ids: string[]; cursor: string | null };
export type IncrementalPage = { ids: string[]; /** continuation for this poll */ cursor: string | null; /** new token once the poll is complete */ token: string | null };

/** Read-only view of a mailbox. Every method must be safe to call again after an interruption. */
export interface MailAdapter {
  /** Address of the connected mailbox. */
  address(): Promise<string>;
  /** Token representing "now", used to poll for mail that arrives after the initial import. */
  startIncremental(since: Date): Promise<string>;
  /** New message ids since `token`; throw CheckpointExpiredError if the token is too old. */
  listIncremental(token: string, cursor: string | null): Promise<IncrementalPage>;
  /** Message ids received in [from, to) (to = null means now), newest first, one page at a time. */
  listWindow(from: Date, to: Date | null, cursor: string | null): Promise<WindowPage>;
  /** Raw RFC 822 message and the folder or label it came from. */
  fetchRaw(id: string): Promise<{ raw: Buffer; folder: string } | null>;
  close?(): Promise<void>;
}
