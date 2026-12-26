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

## Accuracy
Ten songs from each of 267 unseen listeners go in and 20 picks come out, none by the artists entered. On average 3.2 are songs the listener plays most (popular songs: 0.8) and 7.8 are by artists they play most (popular songs: 2.1).

## Credits
Listening data: ListenBrainz. Covers: Cover Art Archive. Playback: Spotify Web Playback SDK. Spotify data is not used for recommendations.
