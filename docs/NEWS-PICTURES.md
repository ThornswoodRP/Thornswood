# Pictures in News

A change people can see brings a picture of it. The picture goes in the pull
request's release note, as a detail under the headline, and from there it goes
wherever the release's notes go: the bot's post in Discord, the News in the
launcher and the News on the site.

```markdown
Release note: Businesses have pages of their own
- Open the Esc menu and pick Office.
- [The Office pages of a business](https://thornswood.net/news-the-office-pages-1a2b3c4d.webp)
```

The line is a link to the picture and nothing else. With a `!` in front it is
read the same, but what a cloud session writes to GitHub has that `!` taken off
on the way, so the plain link is the form that works from everywhere. A link to
a picture anywhere else in a note is refused by the check.

## When a note needs one

The "Release note" check asks for a picture when a pull request changes the
look of a page of the game, a window of the launcher or the installer, or a
page of the site. When nothing looks different (a repair to how a button
works, say), write why on a line of its own below the note instead:

```markdown
No picture: the buttons work again and look as they did.
```

A change to the world itself, a new place or a new creature, is not read off
its files, so the check does not ask. Add a picture when it helps. A note that
says none needs none. The check asks this from pull request 10250 on.

## Putting one in place

Run this from the repository root, then look at the picture it wrote:

```
python scripts/dev/News-Picture.py shot.png "The Office pages of a business" --of page
```

It writes the picture into `site/public`, small enough for the launcher, and
where it came from into `records/news-pictures`, then prints the line for the
note. Commit both files in the same pull request. It needs Pillow, which
`bot/requirements.txt` names.

The caption is required and at most 160 characters (emoji count twice). By
hand, the name starts with `news-`, holds lowercase letters, digits and
hyphens, and ends in `.png`, `.jpg` or `.webp`; the file is under four
megabytes. Never write over a picture an old note uses.

## Where a picture comes from

Show the real thing as it is released, never a drawing of it or a mockup.

- **A page of the game** draws in a browser from its own files, with no game
  running (`--of page`). The harnesses named `game/tests/test-*-browser.js`
  show which files a page loads and what data it is given. Serve the page from
  `game/ui`, or its own art is missing from the picture. Use made-up names,
  say so in the caption, and never put a page over a scene as if the game were
  behind it.
- **The launcher and the installer** are taken from their own window
  (`--of launcher`).
- **The world** needs the game, on a build that has the change (`--of game`,
  with `--taken` for the build and the day).
  `tests/real-client/news-pictures.json` is a run that takes some.

## What each place shows

A note can hold several pictures, and a release holds the pictures of every
note in it.

- **Discord** draws the first ten under the post in blocks of four, the newest
  release's first, with every caption written under the words. Any more are
  named with their captions and links in the post and its file. The bot waits until the site serves every picture it draws before it
  posts, so an announcement never goes out with a missing one.
- **The launcher and the site** show all of them side by side under the
  release's words, each with its caption, and open the full picture.

Only HTTPS pictures at `thornswood.net` with that naming pattern are loaded;
links with queries, another host or another path are plain text. A picture
that cannot be reached leaves the words and its caption readable.

In all three the caption is also the picture's alt text, which a screen reader
says, so write what the picture shows.

A picture changes how a note is shown. It does not change which releases each
News page shows or when a release reaches Main.
