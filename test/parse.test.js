import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseIRC } from '../server/lib/parse-irc.js';
import { parseEmotesTag } from '../server/adapters/twitch.js';

test('parses a tagged Twitch PRIVMSG', () => {
  const line = '@badges=;color=#1E90FF;display-name=CoolUser :cooluser!cooluser@cooluser.tmi.twitch.tv PRIVMSG #somechannel :hello world :)';
  const m = parseIRC(line);
  assert.equal(m.command, 'PRIVMSG');
  assert.equal(m.tags['display-name'], 'CoolUser');
  assert.equal(m.tags.color, '#1E90FF');
  assert.equal(m.params[0], '#somechannel');
  assert.equal(m.trailing, 'hello world :)');
});

test('falls back to prefix nick when display-name is empty', () => {
  const line = '@display-name= :bob!bob@bob.tmi.twitch.tv PRIVMSG #chan :hi';
  const m = parseIRC(line);
  const username = m.tags['display-name'] || m.prefix.split('!')[0];
  assert.equal(username, 'bob');
});

test('ignores non-PRIVMSG commands', () => {
  const m = parseIRC(':tmi.twitch.tv 353 justinfan = #chan :user1 user2');
  assert.notEqual(m.command, 'PRIVMSG');
});

test('parses a Kick Pusher chat frame payload', () => {
  const frame = {
    event: 'App\\Events\\ChatMessageEvent',
    data: JSON.stringify({
      content: 'HYPE just different',
      sender: { username: 'user91', identity: { color: '#53FC18' } },
    }),
  };
  const payload = JSON.parse(frame.data);
  assert.equal(payload.content, 'HYPE just different');
  assert.equal(payload.sender.username, 'user91');
  assert.equal(payload.sender.identity.color, '#53FC18');
});

test('parses Twitch emotes tag into flat ranges', () => {
  const r = parseEmotesTag('25:0-4,12-16/1902:6-10');
  assert.deepEqual(r, [
    { id: '25', start: 0, end: 4 },
    { id: '25', start: 12, end: 16 },
    { id: '1902', start: 6, end: 10 },
  ]);
});

test('empty / missing emotes tag → null', () => {
  assert.equal(parseEmotesTag(''), null);
  assert.equal(parseEmotesTag(undefined), null);
});
