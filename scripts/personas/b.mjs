// Klient till driver.mjs: node scripts/personas/b.mjs <session> <kommando> [argument ...]
// Varje session är en egen webbläsare med egen sparad data. Se kommandon i driver.mjs.
const [session, cmd, ...args] = process.argv.slice(2);
const res = await fetch("http://127.0.0.1:7777", { method: "POST", body: JSON.stringify({ session, cmd, args }) });
console.log(await res.text());
process.exit(res.ok ? 0 : 1);
