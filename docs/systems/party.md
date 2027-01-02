# Party

Who you are working beside this evening. It is not a friendship: it
ends when its people have gone. Friends are [Friends](friends.md).

## How it is made

Look at them. Under somebody who is not in your party, the look
prompt says Invite to party beside its key, P, which sends the offer.
Invite beside somebody near you or a friend who is on, in the Esc menu,
sends it too. It goes to whoever that friend is playing now, a new character
under a new name included, and when they are not in the world it
says so and asks nobody. A prompt appears on their screen with
Accept and Refuse, the same prompt a friend request and a trade
offer use. They do not type a command to answer. The offer stands
for 45 seconds.

People, Party in the Esc menu lists who is in the party, where each of
them is and their health. Leave on it drops you, after a second press.
Nothing about a party is typed in the chat.

Six, including you. A seventh accept is refused. Six is enough for a
scene and small enough that the bonus below does not become a second
ladder.

## Dropping out

Somebody who loses their connection, or whose game closes, keeps their
place in the party for ten minutes. The Party page says "away" beside
them. While the leader is away, somebody who is on has the lead, and the
leader has it back when they return. Whoever is not back in ten minutes
has left. So has somebody who comes back as another character.

Someone using `/invisible` also looks away to the rest of the party.
They stay in the party and keep the lead if they have it. Their position
and health disappear, and the count of people with you leaves them out.
The usual rules for sharing work still apply.

A party comes through a restart of the server the same way: everybody's
ten minutes start when it is back up. A tier 4 dungeon asks for a party of
three at its door and a Legend for four, and a restart in the middle of one does not break it up.

## The bonus

Work done while somebody from your party is with you banks 15% of
that piece. With you means in the same building or cave, or outdoors
near enough to be under Near me on the Online page. At a whole piece it pays one extra. That is every
seventh piece when each piece is worth 1. The heading of the Party page
says it, green while it is being paid. A kill that is worth 4
banks 0.6 of a piece.

Being on the list and standing in another hold pays nothing.

The bonus applies to every trade that already goes through the work
counter: a seam, a log, a fish, a craft, a kill that counts.

## The leader

The person who opened the party is the leader. If they leave without
handing the lead across, the lead passes to the next person still on
the list. A party of one ends.

Anyone in the party can invite. Anyone can leave.

Only the leader can do these three, with the buttons on the Party page:

| Button | What it does |
| --- | --- |
| Remove, beside a name | That person leaves. If two or more remain, the party stays. |
| Make Leader, beside a name | That person becomes the leader. They have to be in the party. |
| Disband | The party ends for everyone in it. |

Remove, Leave and Disband ask for a second press. If the party changes
before the request arrives, the server refuses it and nothing is done.

## Finding them

A party member's name is green above their head. They have a marker
on your map, a dot on the compass, and an arrow on the strip under the
compass with how far away they are. The dot turns with the view, and
shows while they are in the part of the horizon the compass shows.
Indoors in the same place, the strip says "same room" after the
distance and the name is green. Everywhere else it is gold.
The dot has the same two colours. Somebody in another place is
"elsewhere", with no dot, no arrow and no distance, because places
inside have their own coordinates. Settings hides the strip and
the dots (`PartyStrip = 0` in Thornswood.ini).

Map Markers and Compass Markers on the Party page turn each off, for
you alone.

Hiding their name, on [Voice](voice.md), hides the green name. The
marker, the dot and the arrow stay.

A speaking mark uses the colors on [Voice](voice.md), and it sits
above the green name.

## Where this is

The offer, the prompt, the leave, the cap of 6, the 15%, and the
same-cell test are in the server. P on somebody not in your party
sends the offer, and P on a party member or on nobody opens the
page. Invite beside a friend sends the server that friend's
profile id, the one the friends list is kept by, never a name, and
the server asks whoever that profile is playing now. Accept and
Refuse on that prompt are what a person presses. Anyone in the party
can already invite. The bonus is paid as a whole extra piece, not as
a fraction on the screen.

The party and its leader are kept in `private/parties.json`, by account and
character number, with no name. The Party page shows Remove, Make leader and Disband to
the leader, and Leave to everyone. The server answers the lines those buttons
and the prompt's key send, and no help names them. If the leader leaves,
the lead already passes, and a party of one already ends. The green
name, the map marker, and the strip are in the server. The speaking
mark sits above that green name while the microphone is open, and it
does not recolor it.
