# Dig

Song and artist discovery for your phone. Pick music you love and get a mix, with a short reason for each pick. Full songs play through your own Spotify Premium account.

- `docs/` is the app. It is static, with no server and no build step. GitHub Pages serves it from `main` / `docs`.
- `engine/` builds the recommendation data in `docs/data/` from open ListenBrainz data.

## Rebuild the data
Needs Python with numpy, scipy and requests. Collection takes roughly 30 minutes.

    cd engine
    python crawl.py lb 9000 1500      # artists, similar artists, genres
    python listeners.py lb 1400 1500  # sample of public listeners' top artists, no usernames kept
    python songs.py lb 1300 1500      # the same for songs
    python crawl.py lb 0 1200         # add artists the listeners play that the first pass missed
    python songmodel.py lb eval
    python songmodel.py lb ship ../docs/data

## How picks are judged
`python songmodel.py lb testset DIR && node discovery.js DIR` hides songs from 254 listeners and measures both sides: is it right, and is it obvious? Out of 20 picks:

| Level | By a top-300 artist | Artist's biggest song | By an artist they play | ...who is lesser known |
|---|---|---|---|---|
| Familiar | 48% | 66% | 8.4 | 3.0 |
| Balanced | 19% | 0% | 7.0 | 3.1 |
| Deep cuts | 0% | 0% | 4.7 | 4.6 |
| Way out | 0% | 40% | 3.3 | 3.3 |

The levels were chosen with this same test plus reading real picks, so treat the figures as a guide. For small artists the biggest song is a fair introduction, so Way out allows it.

## Credits
Listening data: ListenBrainz. Covers: Cover Art Archive. Playback: Spotify Web Playback SDK. Spotify data is not used for recommendations.
