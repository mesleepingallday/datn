/** What of an error may reach the console: not the values of a query, which hold emails, phone numbers and ban reasons. */

/** The lines of the stack below the message. The message is cut off by its length: it may hold lines like those. */
function framesOf({ stack = '', message }: Error): string {
  const start = stack.indexOf(message);
  return start < 0 ? '' : stack.slice(start + message.length);
}

/**
 * What the database said. Not its `detail` and `where`, which repeat values, as in "Key (email)=(…) already exists".
 * Of the messages only those of class 22 (data exceptions) repeat one, between quotes.
 */
function reasonOf(err: Error): string {
  const { code } = err as { code?: unknown };
  const message = String(code).startsWith('22') ? err.message.replace(/"[^]*"/, '"…"') : err.message;
  return code === undefined ? message : `${message} (${String(code)})`;
}

/**
 * `err` to give to `console.error`. A failed query, also one that is the cause of `err`, becomes text with its SQL,
 * whose values are `$1`, `$2`, …, the reason and the stack; any other error stays as it is. A text loses the values
 * that Drizzle puts at the end of its message.
 */
export function loggable(err: unknown): unknown {
  if (typeof err === 'string') return err.replace(/(Failed query: [^]*?)\nparams: [^]*/, '$1');
  if (!(err instanceof Error)) return err;
  // Drizzle's error, with the driver's as its cause, or the driver's own: both carry the values.
  if ('query' in err && 'params' in err) {
    const driver = 'code' in err ? err : err.cause;
    const reason = driver instanceof Error ? `\n${reasonOf(driver)}` : '';
    return `Failed query: ${String(err.query)}${reason}${framesOf(err)}`;
  }
  const cause = loggable(err.cause);
  return cause === err.cause ? err : `${err.stack}\nCaused by: ${String(cause)}`;
}
