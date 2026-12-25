// Waits MS milliseconds, as a person reading the screen would.
const until = Date.now() + Number(MS);
while (Date.now() < until);
