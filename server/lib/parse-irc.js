// Minimal IRCv3 line parser — enough to read Twitch chat (tags + PRIVMSG).
// Returns { tags, prefix, command, params, trailing }.
export function parseIRC(line) {
  let raw = line;
  const tags = {};

  // @key=val;key2=val2  (optional, leads the line)
  if (raw.startsWith('@')) {
    const sp = raw.indexOf(' ');
    const tagStr = raw.slice(1, sp);
    raw = raw.slice(sp + 1);
    for (const pair of tagStr.split(';')) {
      const eq = pair.indexOf('=');
      if (eq === -1) tags[pair] = '';
      else tags[pair.slice(0, eq)] = pair.slice(eq + 1);
    }
  }

  // :nick!user@host  (optional prefix)
  let prefix = null;
  if (raw.startsWith(':')) {
    const sp = raw.indexOf(' ');
    prefix = raw.slice(1, sp);
    raw = raw.slice(sp + 1);
  }

  // COMMAND
  const sp = raw.indexOf(' ');
  let command, rest;
  if (sp === -1) {
    command = raw;
    rest = '';
  } else {
    command = raw.slice(0, sp);
    rest = raw.slice(sp + 1);
  }

  // params + optional trailing (everything after " :")
  let params = [];
  let trailing = null;
  if (rest.startsWith(':')) {
    trailing = rest.slice(1);
  } else {
    const sepIdx = rest.indexOf(' :');
    if (sepIdx === -1) {
      params = rest.split(' ').filter(Boolean);
    } else {
      params = rest.slice(0, sepIdx).split(' ').filter(Boolean);
      trailing = rest.slice(sepIdx + 2);
    }
  }

  return { tags, prefix, command, params, trailing };
}
