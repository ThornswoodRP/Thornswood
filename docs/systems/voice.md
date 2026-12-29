# Voice

How far a spoken word carries. The launcher holds the microphone.
The game does not. Hold V to talk. O leaves the microphone open. B
steps the distance.

The launcher has to be open. Until it says it holds voice, the
microphone at the bottom of your screen reads NO VOICE. Muffle and
Invisibility do not change these distances.

| Voice | Full strength out to | Gone at | The mark |
| --- | --- | --- | --- |
| Whisper | 0.5 metres | 1.7 metres | Pale blue |
| Ordinary | 1.35 metres | 6 metres | White |
| Yell | 5.3 metres | 30 metres | Amber |

A yell is louder than a whisper at the same spot. Past the far
number, the level is nothing. When forwarding is on, the service sends
audio only to listeners in the same cell closer than the Gone at distance.
Captions and speaking marks keep their separate ranges.

## The mark above the head

While the microphone is open, a mark sits above the head: a round
dot that comes up when they press to talk and goes when they let go,
and that breathes while it is up, the same as the microphone at the
bottom of your own screen. The mark is not words. The server does not hear words. Words above a head are
typed, and they are on [Text chat](chat.md).

The color is the distance that voice is set to. Whisper is pale
blue. Ordinary is white. Yell is amber. A party name stays green, on
[Party](party.md).

The mark is its own mark, above the name. It does not recolor the
name. A friend request, a party invite, or a trade offer is a
different prompt, with Accept and Refuse. It is not this mark.

You see it only when you are inside that person's range, using the
distances in the table above.

You do not see the mark on your own head. The microphone at the
bottom of your screen names the distance you are on, and while you
speak it takes that distance's color: pale blue, white or amber, the
color everybody in range sees above you.

The distance stays what you picked when the connection drops and comes
back: the game tells the room it again on every new connection (#4376,
`tests\test-4376-voice-range-reconnect.js`).

A voice mute hides the mark as well as the sound. Hiding their name
does not hide the mark. Turning off their text does not hide it
either.

## Talking

While you speak, your character makes the talking gestures people in
Skyrim make in a conversation, and stops when you stop.
Everybody who can see you sees it, the same as a wave. It starts only
when you are standing at rest. It never plays over a drawn weapon or
spell, a fight, a seat, a downed or bound body, sneaking, swimming,
riding, walking, or an emote. If you start walking while you talk, it
starts again once you stand still. After an emote, stand up with N or
take a step first. A staff silence stops it, because a silenced
microphone is not talking.

## What you can turn off

Three switches, each for one person, and each only for you. They
work on anyone, not only a friend. None of them tells the other
person. They are saved on the character and they survive a restart.
A staff silence is a different tool, further down.

| Switch | What you stop | How |
| --- | --- | --- |
| Voice | Hearing them, and seeing the speaking mark | Look at them and press L, or Mute beside them on the Online page |
| Text | Their lines in the box, and the words above their head | Hide text beside them on the Online page |
| Name | Their name above their head | Hide name beside them on the Online page |

People, Online in the Esc menu has the three beside everybody who is on,
the last two under the three dots. Muted on that page is everybody you
have switched off, friend or not, online or not, and pressing the switch
again there turns it back on. Block is there too: neither of you hears or reads the
other, and requests between you stop. Mute all strangers, on the same page,
does the voice switch for everybody who is not your friend, and leaves your
own switches as they were. Nobody types a command for any of it.

Turning off their voice does not turn off their text. Turning off
their name does not turn off either. The party map marker and the
arrow on the strip stay when the name is hidden, so you can still
find someone in your party. That is on [Party](party.md).

The look-at prompt offers only the voice switch, on L. The Party page has
no switches; a party member's three are beside them on the Online page.

## Every name

Names over other people, under Settings, turns every name above a head off
and on, for you. A name you hid one person at a time
stays hidden after you turn this off. The party map marker and the
arrow on the strip stay, the same as hiding one name. It is saved on
the character.

## Staff silence

Staff are the Discord roles that already take a staff seat: Owner,
Gamemaster, Dev, Loremaster, Moderator.

`/silence` and the name, then the minutes if not 30 (a day at most)
and why. Their voice, their local text, the words above their head,
and the speaking mark stop for everybody. They are told how long, and
the microphone at the bottom of their screen says SILENCED and stays
still while it lasts, push to talk held or not (#4773). They
cannot lift it. `/unsilence` and the name, from any staff member but the one silenced,
lifts it, and it lifts by itself when the minutes run out. A silence is on the
person, not only the character staff named: it covers every character
of their account on this server, and `/unsilence` on any of them lifts
it (#4640).

The game server saves a staff silence before confirming it. Reconnecting,
reloading the game code or restarting either service keeps the original
deadline. The first voice update after a game restart includes the saved
silences. An unreadable control book is reported and refuses new game logins;
it never becomes an empty silence list. Staff can use a profile number to
`/unsilence` somebody who is offline.

`/silence` on somebody already silenced starts their time again from
then, for the minutes given, so it can make a silence shorter as well
as longer. It does not lift it; only `/unsilence` or the time running
out does.

`/silence` with nothing after it says how it is used.

It also stops them writing in a faction or business chat. That chat
is on [Factions and businesses](factions.md). It does not hide their
name. The three switches above stay personal, and a personal mute
does not lift a silence.

## Voice as words

The voice service can show what someone says as words above their
head, the same line typed chat draws there, for as long as a typed
line stays. It is on by default. Staff can disable captions through the service setting. The launcher makes the words itself, on
your PC, from what the microphone takes while you hold the talk key.
The first time you talk with it on, it downloads what it needs for that,
about 83 MB, once. It knows English only.

Settings has two switches for it on the Voice page, kept on your
character. Both switches start on for a new character and your saved choice is retained. The game
tells the voice service both each time it connects and whenever you
press one. Words never go in the chat box.

When it is on, the service uses a separate distance for captions in
the same cell. By default a whisper reaches 7 metres, ordinary speech
30 and a yell 85. The speaker sees their own.
The service never writes them down. A staff silence stops them, and
so does turning someone's Voice or Text off in P: their words never
reach you.

Staff can tune it without a release:

| Setting | Default | What it does |
| --- | --- | --- |
| `THORNSWOOD_CAPTION_TAIL_MS` | 2000 | How long words still go after the talk key comes up |
| `THORNSWOOD_CAPTION_BURST` | 3 | How many lines may go at once |
| `THORNSWOOD_CAPTION_REFILL_MS` | 1000 | How often one more line is allowed after that |
| `THORNSWOOD_CAPTION_REACH` | the voice reach | A shorter cap, never past the voice reach |

`/health` on the voice service shows whether it is on, how many lines
went out and how many were dropped, and each setting.

Patrick's updated choice makes both caption switches start on. Speech recognition must stay on your PC, captions are never saved, they reach as far as the speaking mark, and a Voice or Text mute hides someone's words. The launcher makes each phrase into words in memory with whisper.cpp (#7844) and sends only the text to the voice relay.

## Where this is

Sound through the voice service (#4665, decided 26 Oct) is built on the
service side and off. With `THORNSWOOD_VOICE_FORWARD=on`, the service
takes each piece of sound from your launcher and passes it on, as it
came, only to the people in the same cell within your voice's reach,
skipping anyone who turned your voice off and sending nothing while
staff have you silenced. The launcher sends its sound there, and plays
what comes back, whenever the service says it is on, and then connects
to nobody's machine. Turning it on is a step of its own, on the Dev
server's voice only until it has been measured there, so it stays off on
the live server. What follows is how it works today.

The three distances, V, O, B, and the voice mute are in the server.
The microphone is the launcher's. A voice mute sets the level to
nothing on your machine. The sound goes from machine to machine, so
the server cannot stop it for you alone without also stopping it for
them, and a personal mute does not tell the other person. Staff
silence is the moderation tool: the service tells every client to
close that microphone and to hear nothing from them.

Text mute is remembered on the character, and the chat service drops
those lines for the person who turned them off. Hiding a name, and
hiding every name, are remembered too, and the name tag is drawn
clear. P lists Mute voice, Hide text, and Hide name for each friend, each person
near you and each person switched off, and Hide every name for the
whole list. The buttons and L send the server the lines `/mute` and
`/hidename` once were, and nobody is told to type them. The look-at
prompt offers only the voice switch, on L, and the party rows in the Esc menu
have no switches yet; Hide text and Hide name for somebody who is not a friend
are under Online in the Esc menu. Whether the prompt gets rows for them too is
asked on #1628.

The mark above the head is drawn while the microphone is open. It
sits above the name, and it does not recolor the name. Whisper is
pale blue and gone at 1.7 metres, ordinary speech is white and gone at
6, and a yell is amber and gone at 30. Same cell first. You do not
see it on your own head. A voice mute hides it. Hiding a name does
not, and neither does turning their text off. The launcher still
draws its own speaking light.

Staff `/silence` stops their voice, what they type, the words above
the head, and the speaking mark for everybody. It does not hide
their name.

Voice and the text chat need the launcher signed in to Discord. The
voice service lets a connection in only with a join token, and it
makes one only when the site says that Discord account owns the
character. While the site cannot answer, nobody new gets into voice
or the chat; a connection already in stays in (#1303, #1315).

Voice has one client: the launcher. It holds the microphone, a
connection to each other person, and the sound. The game had a voice
client of its own in its browser, used when no launcher had the
audio, until #7002 took it out. The voice service also served a plain
browser page of its own at https://thornswood.net/voice/ until #1822.
It had no way to get a join token, because it could not sign in to
Discord, so it could never get in. Nothing linked to it, and it is
gone.

The game's chat connection is on the roster as well, and every join
it makes says it carries no voice. Its place on the roster is marked,
and no launcher connects to anybody marked, so a launcher holds one
connection for each other person with voice and reports that many
(#1925). `tests/test-1925-voice-relay-peers.js` runs it through the
real service. The game reads that connection for where everybody is,
the voice modes and staff silences, which the speaking marks and the
party strip are drawn from. `tests/test-7002-no-game-voice-client.js`
holds the game to no microphone and no connection of its own.

Each launcher connects to everybody the service names on its roster,
and the one who joined first offers. The service always sends the
roster that names somebody before anything that person sends, even to
a connection that has fallen behind (#1869).
`tests/test-1869-voice-negotiation.js` runs the launcher through the
real service.

The service sends each connection where everybody near is once, when
it joins, and after that only who moved. The game's chat connection
can join before the game's voice page listens on it: at the character
choice, or when the launcher's join token comes back first. So the
chat keeps that first view with every move since, and any staff
silence still on, and hands them over when the page listens (#1924).
Without them a page that started listening late never saw anybody
standing still, itself included: no speaking marks until it moved,
and the party strip read the same empty table.
`tests/test-1924-voice-whole-view.js` runs it through the real
service.
