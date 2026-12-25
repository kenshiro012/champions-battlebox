# Credits, Attribution & Legal Notices

## Non-Commercial Fan Project Disclaimer

**Champions BattleBox** is an unofficial, non-commercial, ad-free fan tool created for educational and competitive teambuilding purposes.

Pokémon, Pokémon Champions, and all related names are registered trademarks of Nintendo, Creatures Inc., and GAME FREAK inc. This project is not affiliated with, endorsed by, or sponsored by Nintendo, The Pokémon Company, Creatures Inc., or GAME FREAK inc.

All 18 type icons in `assets/types/*.svg` are original geometric vector graphics authored specifically for this project (no official game sprites or ripped assets are distributed).

---

## Open-Source & Public Data Attribution

When using `scripts/fetch_real_data.py` to refresh game mechanics, base stats, abilities, moves, or learnsets, data is sourced from:

### 1. Pokémon Showdown (MIT License)
- Repository: https://github.com/smogon/pokemon-showdown
- Copyright (c) 2011–2026 Guangcong Luo and other contributors.

```text
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### 2. PokéAPI (BSD-3-Clause / Fair Use)
- Website: https://pokeapi.co/
- Used strictly at build time by `scripts/fetch_real_data.py` with local disk caching (`scripts/.cache/`) and gentle request pacing to retrieve official Japanese move names.
