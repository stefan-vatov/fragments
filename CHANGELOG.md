## [1.10.8](https://github.com/stefan-vatov/fragments/compare/1.10.7...1.10.8) (2026-12-19)

### Bug Fixes

- **e2e:** authenticate and retry the obsidian runtime fetch ([a5524c5](https://github.com/stefan-vatov/fragments/commit/a5524c5474888acf893e174ae844da10d852dbc1))
- **e2e:** keep fixture trash inside the test vault ([2c61cba](https://github.com/stefan-vatov/fragments/commit/2c61cba856ad1263e445f8fb8066d76366b32aa5))
- **library:** claim note names one at a time so overlapping writes cannot share one ([a333395](https://github.com/stefan-vatov/fragments/commit/a333395175f283ee1a6557a74a5f19b8164547ff))
- **search:** fold final sigma so a capital sigma query matches word-final sigma ([cbc6f86](https://github.com/stefan-vatov/fragments/commit/cbc6f862df6608976aa38cab7627c813bc4ff417))

## [1.10.7](https://github.com/stefan-vatov/fragments/compare/1.10.6...1.10.7) (2026-12-08)

### Bug Fixes

- **library:** claim kept drafts as soon as the library reloads ([c69277c](https://github.com/stefan-vatov/fragments/commit/c69277cd233c982a9d33c09acc7ff20a63fa3a4a))
- **view:** keep undo and redo inside the focused fragments field ([340b4e2](https://github.com/stefan-vatov/fragments/commit/340b4e250fd8a5c61439e0afdb73b289f0a4760b))

## [1.10.6](https://github.com/stefan-vatov/fragments/compare/1.10.5...1.10.6) (2026-12-08)

### Bug Fixes

- **drafts:** keep failed, conflicted and removed drafts across a reload ([8a043f6](https://github.com/stefan-vatov/fragments/commit/8a043f69156af3804292d6e7a2feedafe1009f18))
- **library:** release notes outside the folder whenever the library reloads ([cc8f9fa](https://github.com/stefan-vatov/fragments/commit/cc8f9fa723ecaa096c8a447010ed66d2a8f871c6))
- **view:** keep drafts and the open note with their own file ([f5045cd](https://github.com/stefan-vatov/fragments/commit/f5045cda233ed8e4d30f3b376fce98d6a25dc88e))
- **view:** keep the open row through a file rename ([8ca35de](https://github.com/stefan-vatov/fragments/commit/8ca35de0bbdb2655ef478f25b4939ecb19c5241e))

## [1.10.5](https://github.com/stefan-vatov/fragments/compare/1.10.4...1.10.5) (2026-12-08)

### Bug Fixes

- **view:** move focus to the list search when the open note leaves the list ([e97325d](https://github.com/stefan-vatov/fragments/commit/e97325d3d9f0d0e6d4a1579786c3faea7c1fc597))

## [1.10.4](https://github.com/stefan-vatov/fragments/compare/1.10.3...1.10.4) (2026-12-08)

### Bug Fixes

- **library:** drop a moved note's redirect once a file takes its old path ([efea1d3](https://github.com/stefan-vatov/fragments/commit/efea1d3dfc142b892f7c9e229a9bb7bd991ddc00))
- **view:** carry a failed or conflicted draft through an external rename of its note ([cd72336](https://github.com/stefan-vatov/fragments/commit/cd72336d593a948b749b43df2f37b7e5f26e993f))
- **view:** keep focus on the open note's row or tag field through an external rename ([a12fbda](https://github.com/stefan-vatov/fragments/commit/a12fbda8e6384776832676285af0f772ed1e1a38))
- **view:** return a kept draft as a conflict when the open note is renamed onto its path ([9bc2d7c](https://github.com/stefan-vatov/fragments/commit/9bc2d7c16a6e891e31bc454cd4bb524029971319))

## [1.10.3](https://github.com/stefan-vatov/fragments/compare/1.10.2...1.10.3) (2026-12-07)

### Bug Fixes

- **view:** keep the open note and focus through an external rename of it or a folder above it ([acff3e3](https://github.com/stefan-vatov/fragments/commit/acff3e371d91810138f2d14f94a17461c7e9bd2f))

## [1.10.2](https://github.com/stefan-vatov/fragments/compare/1.10.1...1.10.2) (2026-12-07)

### Bug Fixes

- **styles:** keep the list search placeholder's ellipsis while the field has focus ([56d20d6](https://github.com/stefan-vatov/fragments/commit/56d20d616df5539be59b324216a686ea773eded9))
- **view:** move the list off a collection whose folder vanished outside fragments ([4c7a914](https://github.com/stefan-vatov/fragments/commit/4c7a914d0ffc00eb0d22d2bce78671eb6e01e5f8))

## [1.10.1](https://github.com/stefan-vatov/fragments/compare/1.10.0...1.10.1) (2026-12-07)

### Bug Fixes

- **editor:** stop the tag note at two lines and let clicks through to the text ([4df0687](https://github.com/stefan-vatov/fragments/commit/4df0687ad75fbd7cc860dc82c34bc5909d7e3ce2))
- **styles:** end a cut-off list search placeholder with an ellipsis ([85ce2c8](https://github.com/stefan-vatov/fragments/commit/85ce2c8679ba5822661d6d7d691b814eab04119a))
- **view:** keep focus when the open note is deleted or its draft dismissed ([66a96f5](https://github.com/stefan-vatov/fragments/commit/66a96f599c4df95e11cb6169750595fff6078455))

# [1.10.0](https://github.com/stefan-vatov/fragments/compare/1.9.0...1.10.0) (2026-12-07)

### Bug Fixes

- **a11y:** name shortcut buttons without the shortcut and keep it in the tooltip ([464d6e2](https://github.com/stefan-vatov/fragments/commit/464d6e2f27804127da4398efe9d239e7f661951f))
- **a11y:** show the focus ring where an action moves focus ([1e3e2d0](https://github.com/stefan-vatov/fragments/commit/1e3e2d06c0d01c170e7095f67a087d43fcc695ca))
- **commands:** name the obsidian commands after snippets ([f85b104](https://github.com/stefan-vatov/fragments/commit/f85b104dc0b4808a1fc05b09f2ad4138225d1276))
- **editor:** call the open note a snippet in labels, placeholders and banners ([b86503b](https://github.com/stefan-vatov/fragments/commit/b86503b733d90ddd16420e2ef56a8c37fb5a2403))
- **editor:** keep a draft deleted while its note is open for a re-created file ([fd10601](https://github.com/stefan-vatov/fragments/commit/fd106015dbdd21d8d327383ede78b20c2f127325))
- **editor:** name the kept draft's snippet and count the recovery queue ([363570c](https://github.com/stefan-vatov/fragments/commit/363570cdc0d7b5c72dc41cb844f0ca4fefce40b9))
- **editor:** show the tag note over the editor's top gap so nothing moves ([ccbd6df](https://github.com/stefan-vatov/fragments/commit/ccbd6df316ad5dc8f357df209057d621e50c0b70))
- **library:** title new notes "untitled snippet" ([3bf72d7](https://github.com/stefan-vatov/fragments/commit/3bf72d7d2a253ff1487698dcb6b65fe97b053274))
- **list:** name the list, its search and the back button after snippets ([c66f1f3](https://github.com/stefan-vatov/fragments/commit/c66f1f395225c1a2d7bdc2d4ae79d119e793ce94))
- **search:** name the global search and the narrow bar after snippets ([9b2426d](https://github.com/stefan-vatov/fragments/commit/9b2426db9bd60d296026dc44adea24f57461683e))
- **shortcuts:** use cmd on macos and ctrl elsewhere for mod+e, k and s ([9ce0641](https://github.com/stefan-vatov/fragments/commit/9ce0641209cf3cc7dee0f3c23dc348e0f08f2903))
- **styles:** follow the theme's interactive accent ([35334e3](https://github.com/stefan-vatov/fragments/commit/35334e3ffe28bb99ac85d85f8b14f9a031716b9b))
- **styles:** give popover, dialog and banner edges 3:1 on fill and page ([6d2a27a](https://github.com/stefan-vatov/fragments/commit/6d2a27a92d577067771552034a5708f9643555fa))
- **styles:** keep syntax and accent text at 4.5:1 on tinted pages ([480be8f](https://github.com/stefan-vatov/fragments/commit/480be8fee2ec32e7fc89cc62327d5c85b57c88b4))

### Features

- **editor:** put the title first and fold the header search into a button ([94a9b83](https://github.com/stefan-vatov/fragments/commit/94a9b831239cdcf4a9bd7347a09cd23dc94d80c8))

# [1.9.0](https://github.com/stefan-vatov/fragments/compare/1.8.3...1.9.0) (2026-12-07)

### Bug Fixes

- **a11y:** give sidebar collection names, tags and tag chips an automatic direction ([ab7d071](https://github.com/stefan-vatov/fragments/commit/ab7d0715f0ed3751ccba9218fd82d511aa885837))
- **editor:** commit the typed language on enter and report an unknown one at once ([a76e950](https://github.com/stefan-vatov/fragments/commit/a76e95093c6b55f99e823ffd80026f41f7e607ab))
- **editor:** drop every kept draft for a note once one is dismissed or the file version is loaded ([590e18c](https://github.com/stefan-vatov/fragments/commit/590e18c17bb9ad66250158fae2640e86eda68657))
- **editor:** give the tag note its own line under the chips and keep it four seconds ([88ba47c](https://github.com/stefan-vatov/fragments/commit/88ba47c14c72392596bf04aa0b3fa1e592524e30))
- **editor:** keep a deleted note's draft out of a new snippet created at its path ([204cbe3](https://github.com/stefan-vatov/fragments/commit/204cbe34f21e635f19471b11a6c1cd600895de29))
- **editor:** keep a deleted note's draft out of a snippet renamed or moved onto its path ([bf354d2](https://github.com/stefan-vatov/fragments/commit/bf354d2edb60acc0446cec9d69748b424ca456c9))
- **editor:** name the numbered title a move into a taken collection gave ([72b6016](https://github.com/stefan-vatov/fragments/commit/72b6016aaa88b41b31643f24cfa9ad83a4f964e1))
- **editor:** offer a kept draft in the recovery block when its file is deleted while away ([00b9d64](https://github.com/stefan-vatov/fragments/commit/00b9d64acc2518bcff48bc9abcab68b206be48bc))
- **library:** treat a title taken in another case as taken on rename, move and create ([e547e73](https://github.com/stefan-vatov/fragments/commit/e547e7327805ac540f3426bcea85222b3b50defc))
- **list:** keep indented code verbatim in markdown row previews ([88db15b](https://github.com/stefan-vatov/fragments/commit/88db15ba9457a8c0ec83011de827d817c9304fcb))
- **tags:** name an unquoted year in a note's tags as removed when a commit drops it ([fb0e8d6](https://github.com/stefan-vatov/fragments/commit/fb0e8d65316f7ecd3206ca0c9f3c2806144edc07))

### Features

- **a11y:** cycle focus between panes with f6 and shift+f6 ([032607d](https://github.com/stefan-vatov/fragments/commit/032607d3925321ecfafa3166648c5508beba22bd))
- **editor:** start the scratchpad collapsed in windows under 520 px tall ([09dc53b](https://github.com/stefan-vatov/fragments/commit/09dc53bdfe13ecdf81aeb9e5dcf4bf621c6c5691))
- **editor:** toggle edit and preview with ctrl/cmd+e inside fragments ([80c3f5d](https://github.com/stefan-vatov/fragments/commit/80c3f5dcb130bc0b2d90382a316e2cff0c41197c))
- **palette:** offer to create a snippet titled after the query ([4f09e61](https://github.com/stefan-vatov/fragments/commit/4f09e611e6acfe0cacd6882f1cbe445b191666c1))
- **sidebar:** switch to a newly created collection and focus its row ([63c6b76](https://github.com/stefan-vatov/fragments/commit/63c6b76fcbe6ce10e5ed0547eb9af1dad6b66d9d))

## [1.8.3](https://github.com/stefan-vatov/fragments/compare/1.8.2...1.8.3) (2026-12-07)

### Bug Fixes

- **collections:** refuse names obsidian hides or windows renames ([5c33001](https://github.com/stefan-vatov/fragments/commit/5c3300109024b1e55a303aa2670c46091d2bd77d))
- **copy:** end the unknown-language message with a full stop ([1d638f8](https://github.com/stefan-vatov/fragments/commit/1d638f8c6b4f50cbc94b105e46e87600638100be))
- **editor:** clear "title not saved" once the title field reverts ([250ec8b](https://github.com/stefan-vatov/fragments/commit/250ec8b7f0d71a85d971cb7da4d3eb23d78f7b82))
- **editor:** keep a failed draft as a conflict when its file is re-created ([f9d2ffd](https://github.com/stefan-vatov/fragments/commit/f9d2ffd6e9f196bbb2f5e766a9134a65c61b6c1a))
- **editor:** name the numbered title a taken rename was given ([7ff2426](https://github.com/stefan-vatov/fragments/commit/7ff2426f8dacc296ddfe8404453d914f621a1155))
- **list:** strip markdown from row previews of markdown fragments only ([c84c049](https://github.com/stefan-vatov/fragments/commit/c84c049c12c7d6c1efd48e40bbb1766debff34f0))
- **tags:** name an existing tag that a commit replaced or removed ([8688963](https://github.com/stefan-vatov/fragments/commit/86889638641d48e164fad1704421a8d5ec86a525)), closes [#gamma](https://github.com/stefan-vatov/fragments/issues/gamma)

## [1.8.2](https://github.com/stefan-vatov/fragments/compare/1.8.1...1.8.2) (2026-12-07)

### Bug Fixes

- **copy:** end the refused-characters message with a full stop ([c457bfb](https://github.com/stefan-vatov/fragments/commit/c457bfba0c1192eafbe1ddf8bb36e89a7298b18a))
- **editor:** release a left note's draft once it is recovered or kept ([ceb90ba](https://github.com/stefan-vatov/fragments/commit/ceb90bac13d7e61f193efab5ac430c49e7a4f37f))
- **palette:** let a typed command outrank scattered title matches ([fdf5d4e](https://github.com/stefan-vatov/fragments/commit/fdf5d4e577496d5bc692b1b3a61a6a4defea7ca8))
- **tags:** end the tag field with a separator so a new tag is never merged ([45f21fe](https://github.com/stefan-vatov/fragments/commit/45f21fe12926301ff322c8a36161191a7f43ab0b))

## [1.8.1](https://github.com/stefan-vatov/fragments/compare/1.8.0...1.8.1) (2026-12-07)

### Bug Fixes

- **a11y:** keep the copied label swap out of live regions ([d73f926](https://github.com/stefan-vatov/fragments/commit/d73f9267e110344dd426cd85400d8f86623601b8))
- **a11y:** keep the highlight overlay out of the tab order ([f930301](https://github.com/stefan-vatov/fragments/commit/f930301a421bbe747be1b699031a47168dbdbb48))
- **a11y:** return focus when the toast is dismissed ([c2a350f](https://github.com/stefan-vatov/fragments/commit/c2a350f247c9ceb243e3872a1381a7825246be4d))
- **copy:** explain file errors in plain words with a next step ([1a3827b](https://github.com/stefan-vatov/fragments/commit/1a3827bb8a29935f5229d938840cbe42e969c795))
- **copy:** one wording for refused collection names ([d7f653e](https://github.com/stefan-vatov/fragments/commit/d7f653eb463f7e1fb8f9302e8328541658276845))
- **copy:** pluralise counts and show friendly relative times ([c2bf64c](https://github.com/stefan-vatov/fragments/commit/c2bf64c6e621d8f9cd7f2b03af868a8174f4a49d))
- **copy:** say "1 more tag" for a single hidden tag ([db53bdc](https://github.com/stefan-vatov/fragments/commit/db53bdcc8bf6a7aee38cf6c412448e3c5d703854))
- **copy:** use sentence case for interface labels ([e0af182](https://github.com/stefan-vatov/fragments/commit/e0af1829c895309b14a758b6ca756a093b6c40b2))
- **copy:** use the list's noun in its empty library state ([cdcc674](https://github.com/stefan-vatov/fragments/commit/cdcc674c27e49fb2ccfd32000a3b2843d6190f23))
- **editor:** confirm ctrl s on a fragment that is already saved ([124897b](https://github.com/stefan-vatov/fragments/commit/124897b381c30fe9bfd73daddb83c85c0378b8a3))
- **editor:** give the toast its own row in the editor column ([51f4588](https://github.com/stefan-vatov/fragments/commit/51f4588579809db18a4f50f6378369d242617164))
- **list:** start a glide from where the row is drawn ([60e596f](https://github.com/stefan-vatov/fragments/commit/60e596f15d6348c10c78bc478841f87c2d40e3c0))
- **mobile:** enlarge sort and new collection tap areas ([102888d](https://github.com/stefan-vatov/fragments/commit/102888d5478b8c285b710bf2381d0372b04443f3))
- **mobile:** open the command palette from the single-pane bar ([a8125d0](https://github.com/stefan-vatov/fragments/commit/a8125d0af80583f364afcf46cf7a85e6bea8315c))
- **motion:** snap chips and the edit/preview switch from the keyboard ([1b0c2ac](https://github.com/stefan-vatov/fragments/commit/1b0c2ac6b64cb91dfabd40dc04312e8cf8c724a1))
- **palette:** label filtered results and show an empty state ([6e4c7d5](https://github.com/stefan-vatov/fragments/commit/6e4c7d520687fdc3bc3fab0b40a407c1ba866b66))
- **search:** keep global results above the editor toolbar ([42ff6be](https://github.com/stefan-vatov/fragments/commit/42ff6bec432ade93ebe2afe97ffeed83f402f496))
- **search:** keep highlighted matches at 4.5:1 on tinted rows ([31fb7db](https://github.com/stefan-vatov/fragments/commit/31fb7db92fe684e2edc68b98587cc4f1d627559f))
- **search:** mark tag hits in the header search results ([a69aebe](https://github.com/stefan-vatov/fragments/commit/a69aebe332843d63ae43749cd963e93e67f63bf0))
- **search:** name the query when the header search finds nothing ([62b1c09](https://github.com/stefan-vatov/fragments/commit/62b1c0900a856fc87c3032851d34258abf2ef7f5))

# [1.8.0](https://github.com/stefan-vatov/fragments/compare/1.7.0...1.8.0) (2026-12-07)

### Bug Fixes

- **a11y:** keep colour fades under reduced motion ([743a555](https://github.com/stefan-vatov/fragments/commit/743a5555b1391fa061efce11f4b97054da86cadd))
- **editor:** anchor the error toast above the footer with enter and exit transitions ([0662d9b](https://github.com/stefan-vatov/fragments/commit/0662d9bbc9f3753093a4f546c5b7c19d269dcb3a))
- **editor:** keep save and language feedback inside the view ([6af207d](https://github.com/stefan-vatov/fragments/commit/6af207d8e1f0763f0238b1f7a7c1d135d5327840))
- **motion:** snap keyboard highlights in palette, search and nav ([1267ce1](https://github.com/stefan-vatov/fragments/commit/1267ce19cbafc4c6734935f874f1b74267e71062))
- **style:** limit hover styles to fine pointers ([5447f85](https://github.com/stefan-vatov/fragments/commit/5447f859582cefe3f80358355247f47cd9ef78ee))

### Features

- **editor:** confirm copy in place and announce it ([8831996](https://github.com/stefan-vatov/fragments/commit/8831996e904f4ab015e954d92316654791ece5d5))

# [1.7.0](https://github.com/stefan-vatov/fragments/compare/1.6.9...1.7.0) (2026-12-07)

### Bug Fixes

- **collections:** clear a refused name when the dialog closes ([e8dafaa](https://github.com/stefan-vatov/fragments/commit/e8dafaa81952f1bb9ac1a184221efb7c69aabbc5))
- **collections:** describe the folder name limit in bytes ([1f9169d](https://github.com/stefan-vatov/fragments/commit/1f9169d5365584f64aa2a2a5a58931cabb045516))
- **editor:** keep tag input height equal to chips ([d38791d](https://github.com/stefan-vatov/fragments/commit/d38791d30542d6a2e5bc462c728f44e75a48cf0b))
- **editor:** one status and one action in the footer ([532d088](https://github.com/stefan-vatov/fragments/commit/532d088ad6521f410d0f1457aa0cefe74e1abb50))
- **editor:** show select affordance and tell collection from language ([56869ff](https://github.com/stefan-vatov/fragments/commit/56869ff29d351fe4f574cfca2e657106a8a93f63))
- **list:** keep tag pills readable on the selected row ([4dab1df](https://github.com/stefan-vatov/fragments/commit/4dab1dfe3c1098a804a420abb90b442d007df9ea))
- **list:** keep the open row in view when a rename moves it ([0f62d95](https://github.com/stefan-vatov/fragments/commit/0f62d957bdd072ec4b0fb7904e6b8cf6050235fd))
- **list:** recompute the chip row fade when its chips change ([bd27d95](https://github.com/stefan-vatov/fragments/commit/bd27d951cabc319a415ef23ebe5ccab655fdccba))
- **list:** return focus to the search after an empty-state action ([8dcf466](https://github.com/stefan-vatov/fragments/commit/8dcf466acfa49e25784d06a85f81698ad9a81856))
- **list:** show +n for hidden tags and keep short tags readable ([df0bbb4](https://github.com/stefan-vatov/fragments/commit/df0bbb4b3ee6c581fdce4172b863434526f2f496))
- **mobile:** enlarge touch targets without resizing controls ([4005c84](https://github.com/stefan-vatov/fragments/commit/4005c84cea480614d3f84daebff11d33017cf4d7))
- **mobile:** remove duplicate brand and search in narrow layout ([876025f](https://github.com/stefan-vatov/fragments/commit/876025ffa78b6506a1ddf6574a8dffdee230102e))
- **preview:** colour fenced code with the clamped code tokens ([0713cf1](https://github.com/stefan-vatov/fragments/commit/0713cf1ff7b45b7be4ead645baf7e02a47d08e97))
- **sidebar:** indent nested collections by depth ([7e13a87](https://github.com/stefan-vatov/fragments/commit/7e13a87d1aeac4fe2d643345297297084ea541d9))
- **tags:** keep flags and skin tones and drop the joiner obsidian cannot read ([ba66dfc](https://github.com/stefan-vatov/fragments/commit/ba66dfc42e4356fee39877e99d22c7ca482cded4))

### Features

- **search:** highlight why each result matched ([ddf9fbf](https://github.com/stefan-vatov/fragments/commit/ddf9fbf5f4d17dda2004687b8c418456ba43eb83))

## [1.6.9](https://github.com/stefan-vatov/fragments/compare/1.6.8...1.6.9) (2026-12-07)

### Bug Fixes

- **editor:** colour syntax with obsidian code tokens ([c8a1d39](https://github.com/stefan-vatov/fragments/commit/c8a1d392e1713f19fcdbc4c3d83832536255d7d9))
- **editor:** make the recovered-draft banner readable and keep the header in place ([3192663](https://github.com/stefan-vatov/fragments/commit/3192663ea8254430bc842c26881dbf07e9af2454))
- **preview:** keep rendered links and tags readable for any accent ([da88bad](https://github.com/stefan-vatov/fragments/commit/da88bad738b21238401e985e43eae5810ba14f5f))
- **sidebar:** style the command palette key cap and button ([7f7e1ff](https://github.com/stefan-vatov/fragments/commit/7f7e1ff81c86cb62c3b2bfe6a77c962711dd5247))
- **theme:** derive frag tokens from obsidian theme variables ([eb1191c](https://github.com/stefan-vatov/fragments/commit/eb1191cf4ec7682fe75f05ff6a51f40e4581ffc5))
- **theme:** follow the obsidian accent and keep accent off running text ([f463489](https://github.com/stefan-vatov/fragments/commit/f46348996d6a341b7da23d9665ce0d568d0bfe89))
- **theme:** give palette and dialog placeholders the legible subtle step ([9888139](https://github.com/stefan-vatov/fragments/commit/9888139bf77575926f4529c28befa14d1385d3af))
- **theme:** use the obsidian interface font ([e258a48](https://github.com/stefan-vatov/fragments/commit/e258a48f12ae65e7d740692daebc9b2b96c64686))

## [1.6.8](https://github.com/stefan-vatov/fragments/compare/1.6.7...1.6.8) (2026-12-07)

### Bug Fixes

- **editor:** keep a key typed as the text becomes editable after a rename ([95119e2](https://github.com/stefan-vatov/fragments/commit/95119e2289c5ffae0c7dcb8075cd8eeddc413fd7))
- **editor:** keep focus when a conflict's reload button leaves ([7efe5fa](https://github.com/stefan-vatov/fragments/commit/7efe5fa68629b6f7e571b7455627b1d7c5abe753))
- **list:** keep focus on the text when enter follows an arrow at once ([0b5467f](https://github.com/stefan-vatov/fragments/commit/0b5467fc4b91690a46418525a34abcce0f8e62ca))

## [1.6.7](https://github.com/stefan-vatov/fragments/compare/1.6.6...1.6.7) (2026-12-07)

### Bug Fixes

- **editor:** store tags in a form obsidian recognises ([eeba9c9](https://github.com/stefan-vatov/fragments/commit/eeba9c95410de6cba168af567a28c4ab5595d69a))
- **library:** reject duplicate, reserved and invalid collection names ([8ce2ffd](https://github.com/stefan-vatov/fragments/commit/8ce2ffdb32bc6344340f39aebaea6fee64578bd5))
- **list:** describe empty collections and starred accurately ([05f3561](https://github.com/stefan-vatov/fragments/commit/05f35610a8195dd4b5ab771be2b838ea5757177c))
- **list:** keep the open fragment in view after a new filter or a save ([2be01d6](https://github.com/stefan-vatov/fragments/commit/2be01d6299e31c73472c485bb7fdf38cb4d46622))
- **list:** overscan a viewport to avoid blank frames ([619a879](https://github.com/stefan-vatov/fragments/commit/619a87948847cce1d7a40e04b7837bf2336af057))
- **list:** scroll the tag chip row with a mouse wheel and show overflow ([d2f9789](https://github.com/stefan-vatov/fragments/commit/d2f97893bb96382c72109b04dd293f9d89bd944a))
- **palette:** toggle with ctrl k and leave an open form alone ([42f36d8](https://github.com/stefan-vatov/fragments/commit/42f36d8af0916483ebecbf3715a7071c57576432))
- **palette:** truncate long titles, pin the input and keep one highlight in view ([6da267f](https://github.com/stefan-vatov/fragments/commit/6da267f242f2c3e3a325fa31df25e0e2be9c6a75))
- **search:** sort names naturally ([3d9618d](https://github.com/stefan-vatov/fragments/commit/3d9618d22cca9287c7c66022306517c8bb9cef46))
- **sidebar:** reveal and focus a newly created collection ([2797bb2](https://github.com/stefan-vatov/fragments/commit/2797bb2f2137a4a61af6d0e3d73be99bc6fc9a8d))
- **tags:** count list chips within the scope and list every sidebar tag ([5689009](https://github.com/stefan-vatov/fragments/commit/56890096d422f8ba6cb54fe8b0c66b13d140aba5))

## [1.6.6](https://github.com/stefan-vatov/fragments/compare/1.6.5...1.6.6) (2026-12-07)

### Bug Fixes

- **a11y:** announce toggle state once ([948de6f](https://github.com/stefan-vatov/fragments/commit/948de6f455943ef67f1f4fe7929457d93e16e958))
- **a11y:** expose list position and short names for fragment options ([fc14852](https://github.com/stefan-vatov/fragments/commit/fc148521fb093c8d8a986b3379c313d11b449b77))
- **a11y:** give the command palette combobox and listbox semantics ([31360db](https://github.com/stefan-vatov/fragments/commit/31360db8d0548fdcefb8b6406d7b4cfbc1752b6f))
- **a11y:** label regions without triggering obsidian tooltips ([dac997c](https://github.com/stefan-vatov/fragments/commit/dac997c5feee560b94f22c023251f81b32c9d9c8))
- **a11y:** link the collection error to its field ([217a136](https://github.com/stefan-vatov/fragments/commit/217a1361063b2b6eabe85d39a454f0e709fa2908))
- **a11y:** make the sidebar a single tab stop with arrow navigation ([0ec3213](https://github.com/stefan-vatov/fragments/commit/0ec3213017cc74ca1047f88310939c0185ccb20c))
- **a11y:** mark current scope and pressed tag chips correctly ([e8abbf5](https://github.com/stefan-vatov/fragments/commit/e8abbf5c2221224fca17a986f6b2a68d062a06b1))
- **a11y:** order the header search before the title ([a3b7101](https://github.com/stefan-vatov/fragments/commit/a3b7101d1871e99ee6eec710c9670858b08bb2a7))
- **a11y:** show focus rings on primary buttons and drop the palette's inner frame ([19195ab](https://github.com/stefan-vatov/fragments/commit/19195abb0996f2a1ffe6d433ee6590949235b245))
- **editor:** drop a stale save failure once the conflict banner explains it ([c2d358f](https://github.com/stefan-vatov/fragments/commit/c2d358fff824cd804613045448ef551b9386a6be))
- **editor:** keep keys typed while a title rename moves the note ([5822374](https://github.com/stefan-vatov/fragments/commit/582237445372590212eeb9de924603202843a31d))
- **editor:** keep one language suggester per field ([b9c1968](https://github.com/stefan-vatov/fragments/commit/b9c196822a7bceada7d5f8f445812e8c5b04f8db))
- **editor:** return focus to the renamed title in preview ([5113e74](https://github.com/stefan-vatov/fragments/commit/5113e74886423e2e480a27e9c8678c084949c94b))
- **editor:** show a conflict refusal once, in the banner ([8bb2d48](https://github.com/stefan-vatov/fragments/commit/8bb2d48c1ffcf97bb538f833a3fd994d58e6fb69))
- **i18n:** derive list and result text direction from content ([9ac93fd](https://github.com/stefan-vatov/fragments/commit/9ac93fd6e3c7d418f71382bfb49c3d5649720349))
- **keyboard:** scope shortcuts with cross-window node checks in popouts ([86d3743](https://github.com/stefan-vatov/fragments/commit/86d3743b8e467a6f06a66c8246007a2797685d04))
- **layout:** agree on the single-pane breakpoint at exactly 800 px ([6f65fda](https://github.com/stefan-vatov/fragments/commit/6f65fda091b85e949740edd0adf6f6f8d6db7cc0))
- **list:** keep a tab stop and focus when the selected row scrolls away ([53b101b](https://github.com/stefan-vatov/fragments/commit/53b101bc2db627004488517002063e5145d2fc66))
- **list:** keep arrow navigation inside the list in single-pane layout ([30f34b5](https://github.com/stefan-vatov/fragments/commit/30f34b54afcb483837148d47eac733dcd83abce7))
- **list:** open the row the arrows reached when enter follows at once ([0d5426b](https://github.com/stefan-vatov/fragments/commit/0d5426b5b59ea0cf64b6f020d54fb225ddbf334f))
- **list:** show the sort value and disable sorting while searching ([1f03896](https://github.com/stefan-vatov/fragments/commit/1f038967262a5432aadb26d0111fb66b02c33e0e))
- **mobile:** make navigation a toggle and close it on escape ([5e9ca20](https://github.com/stefan-vatov/fragments/commit/5e9ca2007ea1abda7d3ffc2164e9f80802275ca6))
- **scratchpad:** clear the conflict alert after reload from disk ([efdac8e](https://github.com/stefan-vatov/fragments/commit/efdac8eccf76ed92e129e2e55b59daf30b1ea0b1))
- **search:** clear on escape, refocus after clear and reach results by keyboard ([0ac9794](https://github.com/stefan-vatov/fragments/commit/0ac979457180f2aa34574cec958aebfd607e5b44))
- **tags:** leave the note untouched when its tags are committed unchanged ([65a6fe7](https://github.com/stefan-vatov/fragments/commit/65a6fe719492cc4d43fa6673110b9d1ee87726ef))

## [1.6.5](https://github.com/stefan-vatov/fragments/compare/1.6.4...1.6.5) (2026-12-07)

### Bug Fixes

- **dialogs:** restore focus when a dialog closes or a palette pick lands ([d3eb035](https://github.com/stefan-vatov/fragments/commit/d3eb035e40aac28ab58a6554df807e087081dc25))
- **editor:** cancel a language edit on escape ([cfb1d6a](https://github.com/stefan-vatov/fragments/commit/cfb1d6a492ea2d252e4931cc00fa3292dace1555))
- **editor:** keep a conflicted or failed draft when its file changes while away ([cdeda32](https://github.com/stefan-vatov/fragments/commit/cdeda32677b76c9fee1066b19dea027af61d30d6))
- **editor:** keep focus after committing title, tags and language ([1c1642e](https://github.com/stefan-vatov/fragments/commit/1c1642eacf2e9c7902ba474a833b784218fb9742))
- **editor:** stop labelling the fenced save button "save changes" during a conflict ([2fd33e2](https://github.com/stefan-vatov/fragments/commit/2fd33e26337d2fe753b4b27c5ee37b421438d8bc))
- **editor:** truncate long tag chips and titles ([cec4e7f](https://github.com/stefan-vatov/fragments/commit/cec4e7fa1e1e06e44f7f57e58a2022b7cccc5e5d))
- **layout:** keep the fragment body usable when the scratchpad is open ([02d6bb8](https://github.com/stefan-vatov/fragments/commit/02d6bb8b85879cae3114d310a2b30395e8b8f15c))
- **library:** keep code characters in row previews ([c486e30](https://github.com/stefan-vatov/fragments/commit/c486e30f989c024ccbd2c0056f9f82cbe97715af))
- **preview:** align preview code with the editor ([21ac7b7](https://github.com/stefan-vatov/fragments/commit/21ac7b75a9b6832b0f0c771c062276a21ff832ae))
- **scratchpad:** follow external edits while the pad has no unsaved text ([cf85c07](https://github.com/stefan-vatov/fragments/commit/cf85c075fe16ce62df7b758d02b24618cbd8e81d))
- **scratchpad:** wrap the conflict actions inside a narrow pad header ([1d3c768](https://github.com/stefan-vatov/fragments/commit/1d3c768700e3dbe1a9ee33e629bf3e296b06dd4c))
- **search:** keep focus and clear stale queries in the header search ([1f0b737](https://github.com/stefan-vatov/fragments/commit/1f0b737907d012b1f99321e48615e74591c18957))
- **view:** observe resizes with the popout's own resizeobserver ([8021082](https://github.com/stefan-vatov/fragments/commit/802108297b7a32ea50ff460cf4dd0b37df79d9ce))

## [1.6.4](https://github.com/stefan-vatov/fragments/compare/1.6.3...1.6.4) (2026-12-07)

### Bug Fixes

- **editor:** clear "title not saved" when the title is tried again ([8c639e3](https://github.com/stefan-vatov/fragments/commit/8c639e3c8c928ccb49be5262e7d41cff713a7aad))
- **editor:** delay the creating placeholder to avoid a one-frame flash ([90ca670](https://github.com/stefan-vatov/fragments/commit/90ca670b0af1468966f323fba9ac33b88c931ef8))
- **editor:** keep the highlight overlay scrolled with the textarea after repaint ([c9d41f3](https://github.com/stefan-vatov/fragments/commit/c9d41f3dacb2d2643f2e2a07f108b9e3fc59eaf1))
- **editor:** offer load-file-version to end an external-edit conflict ([7256c73](https://github.com/stefan-vatov/fragments/commit/7256c73b8961c5ba32579b7d1fbb4a85a1d84d15))
- **editor:** paint typed text immediately and debounce only highlighting ([1137af4](https://github.com/stefan-vatov/fragments/commit/1137af4db0cac67a1847129325050d0462cef67a))
- **editor:** reload the open fragment when it changes on disk after a local save ([48308bf](https://github.com/stefan-vatov/fragments/commit/48308bf6dd8810b92ea6572b622650d9df73604a))
- **editor:** reset save backoff when the draft owner changes ([0d6474a](https://github.com/stefan-vatov/fragments/commit/0d6474a44bd7a5cbf5c45c1ee29de1960b578078))
- **scratchpad:** describe conflicts accurately and offer copy beside reload ([17f4c32](https://github.com/stefan-vatov/fragments/commit/17f4c32075b76701ba5c506d6acfa4881a0a2742))

## [1.6.3](https://github.com/stefan-vatov/fragments/compare/1.6.2...1.6.3) (2026-11-24)

### Bug Fixes

- **library:** keep own-write records for notes carried through a reload ([bf4d1d9](https://github.com/stefan-vatov/fragments/commit/bf4d1d92e6bf4e4f25698174390ec38256ea3594))
- **vault:** keep the open draft through an external collection folder rename ([e369fc5](https://github.com/stefan-vatov/fragments/commit/e369fc5be63bda16b97531173144feba7800455d))

## [1.6.2](https://github.com/stefan-vatov/fragments/compare/1.6.1...1.6.2) (2026-11-15)

### Bug Fixes

- avoid a no-longer-available error while recovering ([16c27ba](https://github.com/stefan-vatov/fragments/commit/16c27ba6bf44626d118fa6f43b96a491609431da))
- avoid misleading errors when a draft is recoverable ([3dd3fe3](https://github.com/stefan-vatov/fragments/commit/3dd3fe362719e2d2fe48968591ae3270b3bff3d3))
- catch the host-consumed ctrl+k at window capture ([3ec95b9](https://github.com/stefan-vatov/fragments/commit/3ec95b9247caaf74e67b2d221086df19eeaccc55))
- flush a pending title before changing collection ([29bdc99](https://github.com/stefan-vatov/fragments/commit/29bdc9942747441ddc9c5f49f7f67aca0e4f52d0))
- keep a draft when another window trashes the note ([ea1fba3](https://github.com/stefan-vatov/fragments/commit/ea1fba33a8d80f6a0b21698533f391e9f6ebebb4))
- keep a newline after an empty frontmatter fence ([d141e08](https://github.com/stefan-vatov/fragments/commit/d141e0875d5d1d630582b94dbf61af3d7f9100a3))
- open the command palette with ctrl+k ([dacb78a](https://github.com/stefan-vatov/fragments/commit/dacb78aa39aeede13a411a1fb14521b4c6927fa2))
- reject over-long fragment titles ([f49d9ab](https://github.com/stefan-vatov/fragments/commit/f49d9abffb59b6dbec9cc329860ea7245f93b06e))
- reject stale drafts from another window ([8611d43](https://github.com/stefan-vatov/fragments/commit/8611d4354d3038f5dda5525f2cc4e19239b756ae))
- report over-long collection names in the dialog ([6fefe39](https://github.com/stefan-vatov/fragments/commit/6fefe39b1001742dab01d9b719aeaafbc96d9998))
- report rejected title edits instead of saved ([793b17c](https://github.com/stefan-vatov/fragments/commit/793b17caffac698eda3aa7a6dda0ec155eac35f5))
- show errors inside the fragments view ([a3ca8c6](https://github.com/stefan-vatov/fragments/commit/a3ca8c64065be9127693cf016e65061bf1bfa5e0))

## [1.6.1](https://github.com/stefan-vatov/fragments/compare/1.6.0...1.6.1) (2026-11-15)

### Bug Fixes

- preserve drafts and app windows through UI transitions ([4126daa](https://github.com/stefan-vatov/fragments/commit/4126daaf7bd938691d32fde7a5776868f395c849))

# [1.6.0](https://github.com/stefan-vatov/fragments/compare/1.5.7...1.6.0) (2026-11-15)

### Bug Fixes

- add an error boundary with a retry to the view ([b6d9dcd](https://github.com/stefan-vatov/fragments/commit/b6d9dcd040a16a08ed165a71a6c7788bea3029d8))
- adopt view state applied to an open leaf ([afbe539](https://github.com/stefan-vatov/fragments/commit/afbe539c4ab068189875a0ec4ce264f92ec39ef2))
- bound body index retries ([0aac642](https://github.com/stefan-vatov/fragments/commit/0aac642589c84a66f4db23562b8017bc772dd82d))
- cache the collection list per library revision ([4504c25](https://github.com/stefan-vatov/fragments/commit/4504c25681a2075fa0f9e5e354ca78bbee0b51e5))
- cancel a title edit on escape ([b85c0fd](https://github.com/stefan-vatov/fragments/commit/b85c0fdee68416e36f2cfd9fce4d817205ed11fb))
- check the reserved scratchpad path after de-duplication ([6b6529f](https://github.com/stefan-vatov/fragments/commit/6b6529f7bbde691473a9c8351f69202731c39f5a))
- close the global search results when focus leaves ([e138837](https://github.com/stefan-vatov/fragments/commit/e138837c83eb24aabb6568f8984b91fce0c1465c))
- commit tag edits to the fragment they were typed for ([8a9943c](https://github.com/stefan-vatov/fragments/commit/8a9943c7cd0ecfcb6729d779fbbf513eed171f10))
- compute the palette results only while it is open ([72ae798](https://github.com/stefan-vatov/fragments/commit/72ae798027c7d06e8d305fe1e0e6e308cd587186))
- debounce syntax highlighting while typing ([31cf131](https://github.com/stefan-vatov/fragments/commit/31cf131a1f07b64b57e829db20bb5fd05d2d95cb))
- deduplicate fragment tags ([e52c729](https://github.com/stefan-vatov/fragments/commit/e52c729099d42a0b8029b02cef9bcd4f39aef774))
- disable copy until the fragment body has loaded ([2232f3b](https://github.com/stefan-vatov/fragments/commit/2232f3b8b85d77994147e64bf959536b3d5bf769))
- drop satisfied star intents so external changes apply ([c817782](https://github.com/stefan-vatov/fragments/commit/c817782901c5517191fda61f2b97a52af62a8c39))
- expose full collection names in a tooltip ([31f243e](https://github.com/stefan-vatov/fragments/commit/31f243ef156b0d81082b71fc67c944bbb6d983b5))
- expose selection state to assistive technology ([852b39d](https://github.com/stefan-vatov/fragments/commit/852b39d5fe0031de25d471c2c33e993f13439fdb))
- expose the fragment's file path in the header ([eecbf5e](https://github.com/stefan-vatov/fragments/commit/eecbf5e5675fea23c77585fd5bc4f7bb5b9c1a5a))
- fall back to plain text in forced-colors mode ([f319453](https://github.com/stefan-vatov/fragments/commit/f319453bd2b3fd78e731b0b107a21f97bf7305e8))
- fall back to the file name for blank frontmatter titles ([f5cc944](https://github.com/stefan-vatov/fragments/commit/f5cc9446b0af4329304f167a964c06be7de4605a))
- flush drafts before detaching the view on unload ([f6ed8b9](https://github.com/stefan-vatov/fragments/commit/f6ed8b9514cf124d233e303b732fd295bbf9e566))
- follow moved files when a folder is renamed externally ([0109338](https://github.com/stefan-vatov/fragments/commit/010933841668e285d7168dd19432d7aaaeb1c966))
- follow the moved file when its title write fails ([2aa5b8b](https://github.com/stefan-vatov/fragments/commit/2aa5b8be876adad67d716399f4e1ac432c7886fd))
- give list rows a machine-readable timestamp ([8b491c8](https://github.com/stefan-vatov/fragments/commit/8b491c8a1567c988bc2d161fe1bffa4471a589aa))
- give the command palette input an accessible name ([dcabec8](https://github.com/stefan-vatov/fragments/commit/dcabec8132c3f88dfc609341442e7f53f4e47047))
- give the icon-only buttons accessible names ([9e6e802](https://github.com/stefan-vatov/fragments/commit/9e6e802a98181cc8e86eb037bd55771699eb16e3))
- give touch controls 44px targets ([71f102c](https://github.com/stefan-vatov/fragments/commit/71f102c61d4b981b4bc833e0ef42d2bed89e8fad))
- guard the new-collection dialog against double submit ([b299ee2](https://github.com/stefan-vatov/fragments/commit/b299ee2b161ff3a321f407fdfad83318e314b98c))
- harden the headless harness against closed targets and wrong popouts ([d99d38f](https://github.com/stefan-vatov/fragments/commit/d99d38f9dcc1e3852be16a048d88b0a2ecdb4904))
- highlight large fragments instead of silently disabling it ([a35fa08](https://github.com/stefan-vatov/fragments/commit/a35fa081dceb98cdb8aa8091dff243ca10a996dd))
- honour common spellings of the starred flag ([d2841c1](https://github.com/stefan-vatov/fragments/commit/d2841c1ffc468d762d4086a402d478e3ed019238))
- ignore a second folder change while one is reloading ([af0724c](https://github.com/stefan-vatov/fragments/commit/af0724c8afe1d4da331bd3f2406efb4fe6c19a7a))
- ignore body reads that started before a path was replaced ([a319462](https://github.com/stefan-vatov/fragments/commit/a31946295ea969b0a55811144f0fe344725e221c))
- ignore enter while an IME composition is active ([c5f11b1](https://github.com/stefan-vatov/fragments/commit/c5f11b17e8463328f568b34adb2e54e8b1572353))
- keep a deleted fragment's draft recoverable ([417cb02](https://github.com/stefan-vatov/fragments/commit/417cb02aa70e3ebfe18be9288a9a46cb0e9a0362))
- keep a failed draft when switching fragments ([4b02e1a](https://github.com/stefan-vatov/fragments/commit/4b02e1acab9df76c6c093e6a448ab1e688e27e4d))
- keep a restored main-window leaf docked ([d6e6e55](https://github.com/stefan-vatov/fragments/commit/d6e6e558469f67a9de9aa75347042205ab8c6466))
- keep an in-progress title edit across external changes ([f240eb3](https://github.com/stefan-vatov/fragments/commit/f240eb3182093849e187fedc3c093eac95d28bb6))
- keep failed drafts attached to their file ([d20cc61](https://github.com/stefan-vatov/fragments/commit/d20cc61ef6b93cd17ca2d8e6da0b0412b3a7ccb9))
- keep focus in the editor after trashing a fragment ([5512275](https://github.com/stefan-vatov/fragments/commit/5512275f171376e37d950e7b0f27a7bc208bc82d))
- keep inputs at 16px to prevent mobile zoom ([b320871](https://github.com/stefan-vatov/fragments/commit/b3208716b080a05ad7517484d8f8b47b2386c9f1))
- keep list filters when picking from a global picker ([03cd7f9](https://github.com/stefan-vatov/fragments/commit/03cd7f9eaec8620bc81956d42c0e99c5f8fc646c))
- keep recency for property-only writes ([262f94d](https://github.com/stefan-vatov/fragments/commit/262f94dc6cf405a523f490817ab5f1a6d87c67ae))
- keep relative times fresh while the view stays open ([64e8f1a](https://github.com/stefan-vatov/fragments/commit/64e8f1a03dd55fc977b5cddeeaaeaf21015381b4))
- keep relocations transitive and pruned ([e998477](https://github.com/stefan-vatov/fragments/commit/e99847793ee81e3cea79a2efff76088fbe6aa4c4))
- keep restored duplicate leaves and collapse only on explicit open ([2d50f67](https://github.com/stefan-vatov/fragments/commit/2d50f670202200229b4315cdf235ad321cdf312f))
- keep the dev build out of the repository root ([9c83d69](https://github.com/stefan-vatov/fragments/commit/9c83d69c9fa279d1ce53f62e773803f073114cfe))
- keep the draft when the open file is renamed outside Fragments ([98c4038](https://github.com/stefan-vatov/fragments/commit/98c4038dac81c7ebfb52ce0c8a035df085630805))
- keep the highlighted result inside the current list ([9e2400a](https://github.com/stefan-vatov/fragments/commit/9e2400ab1cfbe08a8980d779907438773328deea))
- keep the library pointed at a renamed root folder ([7831b88](https://github.com/stefan-vatov/fragments/commit/7831b88d86aed6ece52e616f97d70cf2394a7c6a))
- keep the library usable when the stored folder is not a string ([a186167](https://github.com/stefan-vatov/fragments/commit/a186167114d47d9d843bcfe2586991a401ad85ce))
- keep the scratchpad available with no fragment selected ([e2233f3](https://github.com/stefan-vatov/fragments/commit/e2233f337f553172908804eacc6242eaf13ad9b5))
- keep the scratchpad conflict instead of overwriting the external text ([c9ec607](https://github.com/stefan-vatov/fragments/commit/c9ec607e61f38a066bcabfe8c2cc89e72e07059a))
- keep the scratchpad editable after a read error ([031c6be](https://github.com/stefan-vatov/fragments/commit/031c6bef408994431dfe37e9cb1674c2d2cbbb71))
- keep the selected tag chip visible in the filter row ([72ca166](https://github.com/stefan-vatov/fragments/commit/72ca1669c831fb1182fcbd8ec0a7915a373883d4))
- keep valid tags when one frontmatter tag is malformed ([24af31a](https://github.com/stefan-vatov/fragments/commit/24af31ad7ec8ff26b91b06a1b8e9b6796c2557a9))
- label the fragment list and announce its count ([51268a9](https://github.com/stefan-vatov/fragments/commit/51268a9ffe4105ee0a4f8c1a81840d666db9b769))
- let a conflicted scratchpad reload from the file ([9dc1894](https://github.com/stefan-vatov/fragments/commit/9dc18942071092ec34eb0280966eb5cd0a1f281a))
- let a short leaf shrink instead of clipping ([a7b5e64](https://github.com/stefan-vatov/fragments/commit/a7b5e64c1ad3c7272efdb1f0a5414efb67457584))
- let text controls follow their content direction ([170ee54](https://github.com/stefan-vatov/fragments/commit/170ee54b00c58f86a5d08b76d4079f0d426f3048))
- let the list search be cleared ([123d08a](https://github.com/stefan-vatov/fragments/commit/123d08aac0592e5ad0060ae774d35a10c1800b9f))
- make the global search placeholder match what it searches ([ffbd9bb](https://github.com/stefan-vatov/fragments/commit/ffbd9bbbe6a476e3ac0630f40cfe25e5247dfb20))
- move focus into the visible mobile pane ([4d47f92](https://github.com/stefan-vatov/fragments/commit/4d47f92cdf6356c00b0e4151ed37e0670a6cf226))
- name the global search listbox and keep focus on its input ([0bc5ed7](https://github.com/stefan-vatov/fragments/commit/0bc5ed76013496e02400aa38ac6686f597ccdd9f))
- notice when the scratchpad file is deleted outside Fragments ([c40b12d](https://github.com/stefan-vatov/fragments/commit/c40b12deeb8ae67384847a49fe3c6451f0bb415b))
- open a fresh popout instead of replacing an unrelated tab ([485bd59](https://github.com/stefan-vatov/fragments/commit/485bd59f098ee3dba2f91da9c1b5042b86850eb0))
- open the new-collection dialog empty ([d8edda1](https://github.com/stefan-vatov/fragments/commit/d8edda1133f533103fe16573e1575cf260f29622))
- preserve the frontmatter/body separator when saving ([3d0a6e7](https://github.com/stefan-vatov/fragments/commit/3d0a6e7982cb3c5282f8f0c51032a28b2e3e83a3))
- queue view commands until the shell is installed ([95024b4](https://github.com/stefan-vatov/fragments/commit/95024b4a20674509b7884c73eeda229d5fcb8d6d))
- rank palette results with the search scorer ([baa85d6](https://github.com/stefan-vatov/fragments/commit/baa85d65ff51fca8e4072c06236c86e849144fac))
- refresh collections when folders change outside Fragments ([208fb52](https://github.com/stefan-vatov/fragments/commit/208fb52f7ceedaf3189b5167714847098090405b))
- reject dot segments in collection names ([ba0be80](https://github.com/stefan-vatov/fragments/commit/ba0be80a679a833516c89dcf68e3301e8b0ab16d))
- reject traversal segments in restored scopes and folders ([fc8c530](https://github.com/stefan-vatov/fragments/commit/fc8c53048f3670e823a2726989e61bf7d57ef539))
- reload the library even when the renamed root cannot be saved ([85460aa](https://github.com/stefan-vatov/fragments/commit/85460aa2fdd77a76936b6390f64941c70340fa28))
- remove the non-interactive chevron from the tags heading ([3e206e3](https://github.com/stefan-vatov/fragments/commit/3e206e382c7d903f14da61c404f62767cfba2c73))
- render list previews from markdown text instead of stripping brackets ([1bbad8e](https://github.com/stefan-vatov/fragments/commit/1bbad8ec9e0eb2ce6de11dcdb49367cffd5caa70))
- render the sidebar section labels as headings ([bafa042](https://github.com/stefan-vatov/fragments/commit/bafa042d7e76a8bd2d8c3c38ef9598d865a2fddb))
- report a collection name that collides with a file ([61cb989](https://github.com/stefan-vatov/fragments/commit/61cb989019a36feeecdc0845203116b659a1e242))
- report an unknown language instead of silently reverting ([7d3afed](https://github.com/stefan-vatov/fragments/commit/7d3afed8db0692a81088d287f427fdf65c573a00))
- report the scratchpad as unsaved until it exists ([99a7224](https://github.com/stefan-vatov/fragments/commit/99a7224b7ac3ef3b8c771ca0c64b3c8f1435fc7c))
- restore the view without stealing focus ([de536fa](https://github.com/stefan-vatov/fragments/commit/de536faa8913a20520a5886e4bd91c9808fbd7fd))
- retry a failed autosave with backoff ([09260c3](https://github.com/stefan-vatov/fragments/commit/09260c3a75aa530e2b88c174a2e68d2ca1f31835))
- retry a failed body index instead of leaving it empty ([830c1c6](https://github.com/stefan-vatov/fragments/commit/830c1c63a5675c16d7aec87f16d0a5179d213224))
- return the fragment list to the top when the filter changes ([e2aeae8](https://github.com/stefan-vatov/fragments/commit/e2aeae8cf6008b43f590dc2c176d3fcf6cdbbbd2))
- run typescript-only test files ([20314bb](https://github.com/stefan-vatov/fragments/commit/20314bb22b3f1ea75c24611447523f108eae88c5))
- sanitise renamed and moved file names across platforms ([32fd263](https://github.com/stefan-vatov/fragments/commit/32fd2632e70563371b6978822a5b7b98c8cc4f65))
- separate filtered emptiness from an empty library ([96906eb](https://github.com/stefan-vatov/fragments/commit/96906ebdb3bfc0702d8235b947b0d432d8a9c69e))
- settle queued view actions when a command rejects ([3cf32ba](https://github.com/stefan-vatov/fragments/commit/3cf32ba9f5a3302fa0c4315b72e45bb9c61db902))
- settle queued view actions when the plugin unloads ([47a6478](https://github.com/stefan-vatov/fragments/commit/47a64782fa0ac86e6c494145a86ae0eead41f7b0))
- show a retry when a fragment body cannot be read ([b191eff](https://github.com/stefan-vatov/fragments/commit/b191eff4bb99bd51503b2f94f7c391ccbcd10fc7))
- show an error when a markdown preview fails to render ([c536d4e](https://github.com/stefan-vatov/fragments/commit/c536d4ed9284227aa11f024f6eb115d18742e403))
- show counts consistently in the navigation and filter chips ([3abb90f](https://github.com/stefan-vatov/fragments/commit/3abb90fb941a947ac4d1bc51930493123e93d30d))
- show indexing state instead of no content while bodies load ([4f29afb](https://github.com/stefan-vatov/fragments/commit/4f29afb61d245fe59e1ed10e564e2d908f4c103e))
- show the library folder and flag a missing one ([61f4ab7](https://github.com/stefan-vatov/fragments/commit/61f4ab77876e16065ded1fd87dc054d1c3bcd62b))
- size the pane layout from the leaf width ([b27aebf](https://github.com/stefan-vatov/fragments/commit/b27aebfbe78c4ae2b3fe0bc6a446ac7cb1b922e5))
- skip re-reading unchanged bodies on load ([3a948cd](https://github.com/stefan-vatov/fragments/commit/3a948cd49c66264217a4e410f9a52805a9fd5290))
- skip the draft re-read after our own writes ([706918d](https://github.com/stefan-vatov/fragments/commit/706918d200cea28fd28c374c05eb9fe0887c6867))
- skip the library reload when the folder is unchanged ([aaa0817](https://github.com/stefan-vatov/fragments/commit/aaa0817729dcd889c34dec5ec45972d2a07950dc))
- stop body reads when the plugin unloads ([533a912](https://github.com/stefan-vatov/fragments/commit/533a9120d48de21204f19954a4f868ed5f684d07))
- stop marking the editor busy while it loads ([0f19fa7](https://github.com/stefan-vatov/fragments/commit/0f19fa77097e9cb1917ba4bf3fd034d89a94e396))
- stop mobile keyboards from mangling tag and collection names ([5504f5a](https://github.com/stefan-vatov/fragments/commit/5504f5a97fc9bb3efafd7e869133fce4b4c4d5fe))
- stop truncating the global search query ([1affb14](https://github.com/stefan-vatov/fragments/commit/1affb14bb22303feb9ea3081bcebd575ae084503))
- strip a trailing .md suffix from renamed titles ([2621a7e](https://github.com/stefan-vatov/fragments/commit/2621a7eabb775a48e469775c376351258d1b0591))
- toggle the star against the latest intent so a double click reverts ([52990ca](https://github.com/stefan-vatov/fragments/commit/52990cae5dd34dc446c20a6c6b723ce8e450d90e))
- treat the scratchpad path case-insensitively ([fdcae82](https://github.com/stefan-vatov/fragments/commit/fdcae82b6206dae06847caf6a08681b47910e2a7))
- unload the markdown preview components ([06e27a0](https://github.com/stefan-vatov/fragments/commit/06e27a0c07904a86267fce6a3362057e83c1c5d0))
- use the view's own window for clipboard and confirmation ([35ec3ec](https://github.com/stefan-vatov/fragments/commit/35ec3ec537594f4122c668a18da9e56a7406b0fe))
- wait for a queued scratchpad save before reading ([add2bc3](https://github.com/stefan-vatov/fragments/commit/add2bc31daca7c538d691e4910544232e996cefd))

### Features

- add keyboard navigation to the fragment list ([3aee34d](https://github.com/stefan-vatov/fragments/commit/3aee34da69449b1e339e2a095d0a9f13caa3a0ed))
- persist the view state with the leaf ([6cc411f](https://github.com/stefan-vatov/fragments/commit/6cc411fd6473833aef27334626e7def897f2e1b1))

### Performance Improvements

- count footer words in a memoized scan ([0308142](https://github.com/stefan-vatov/fragments/commit/0308142f9e08d81c41bf32cfd364904394fb0075))
- emit once after the body index ([324ddcd](https://github.com/stefan-vatov/fragments/commit/324ddcda4d1085ce4cba49eed617574c95aa6934))

## [1.5.7](https://github.com/stefan-vatov/fragments/compare/1.5.6...1.5.7) (2026-11-02)

### Bug Fixes

- isolate drafts and finish saves before fragment renames ([007f4c0](https://github.com/stefan-vatov/fragments/commit/007f4c0415508324e2b8773f2b115cdeba889ba8))

## [1.5.6](https://github.com/stefan-vatov/fragments/compare/1.5.5...1.5.6) (2026-11-02)

### Bug Fixes

- block stale title edits while creating fragments ([ef31702](https://github.com/stefan-vatov/fragments/commit/ef31702c094b0ca4bdd8ed4f2aacbfc8ae3a8358))

## [1.5.5](https://github.com/stefan-vatov/fragments/compare/1.5.4...1.5.5) (2026-10-27)

### Bug Fixes

- add suffixes for duplicate fragment names ([eeccb73](https://github.com/stefan-vatov/fragments/commit/eeccb7329d8aed8a6be587451f3c2eac3db79ec3))

## [1.5.4](https://github.com/stefan-vatov/fragments/compare/1.5.3...1.5.4) (2026-10-27)

### Bug Fixes

- keep fragment renames on the intended note ([c4da61d](https://github.com/stefan-vatov/fragments/commit/c4da61d5d41332c4e4d0e41e9e8541d0880f2a36))

## [1.5.3](https://github.com/stefan-vatov/fragments/compare/1.5.2...1.5.3) (2026-10-27)

### Bug Fixes

- preserve fragment selection and dialog focus ([24209b1](https://github.com/stefan-vatov/fragments/commit/24209b11265a88c46761596682d3ee15667ae63c))

## [1.5.2](https://github.com/stefan-vatov/fragments/compare/1.5.1...1.5.2) (2026-10-25)

### Bug Fixes

- **app:** clamp the virtual list window when the list shrinks ([83115c0](https://github.com/stefan-vatov/fragments/commit/83115c0688bb956f79d0af6baee1c4b0434d6b01))
- **app:** clear the active filter when picking from the command palette ([9dbacd0](https://github.com/stefan-vatov/fragments/commit/9dbacd0e30340039c68b2bf184e739148d53dbc9))
- **app:** keep the editor on the open fragment when entries change ([3fc842b](https://github.com/stefan-vatov/fragments/commit/3fc842b07f44357a31a564a6a9c87a6e88f5786a))
- **app:** let the scratchpad recover from a write conflict ([c27d13d](https://github.com/stefan-vatov/fragments/commit/c27d13d93f4628d79f085863f9ffac3c570ad7fd))
- **app:** never let a stale read overwrite a draft typed while it was in flight ([8755767](https://github.com/stefan-vatov/fragments/commit/875576709d1685203db32df7509e03e1847b08d7))
- **app:** render markdown preview off-screen before swapping it in ([db96e91](https://github.com/stefan-vatov/fragments/commit/db96e91f9c13aa5e478fe938e4c125b609f776da))
- **app:** reset draft bookkeeping when the selection is cleared ([3573af8](https://github.com/stefan-vatov/fragments/commit/3573af8a22ad795fb673658dd8fe8867b5c9a49f))
- **app:** restore the title input when a rename is rejected ([a565f7b](https://github.com/stefan-vatov/fragments/commit/a565f7b7f435fd365eb079c9cf528aa78919203e))
- **app:** save the open draft before trashing the fragment ([00e5885](https://github.com/stefan-vatov/fragments/commit/00e5885fa2cf5f4a61afacfa261761e12b992a9d))
- **app:** scope fragments keyboard shortcuts to the fragments view ([b32315e](https://github.com/stefan-vatov/fragments/commit/b32315ea0f0eb6e76c890b4dbf53a9d587f7921e))
- **app:** serialize fragment mutations and guard selection retargeting ([7c1be71](https://github.com/stefan-vatov/fragments/commit/7c1be7188c50de8c1d94466d3d85132bc20b07df))
- **app:** submit the new collection dialog on enter ([9d65c3f](https://github.com/stefan-vatov/fragments/commit/9d65c3f5793a444ff0c36bec66be227673cec0cb))
- **languages:** treat empty language input as no choice ([abdb158](https://github.com/stefan-vatov/fragments/commit/abdb1586883e44b8adb7bdd1496ef5a8ad287bc4))
- **library:** avoid false conflict when a queued write repeats a snapshot ([946f812](https://github.com/stefan-vatov/fragments/commit/946f812137171f8c7ccf1d0458a7ffb3b4984ef6))
- **library:** canonicalise and validate the fragments folder ([8d58e07](https://github.com/stefan-vatov/fragments/commit/8d58e0702140e9a0d161195b152c0e737f8d5228))
- **library:** canonicalise tag case on read and write ([536b656](https://github.com/stefan-vatov/fragments/commit/536b656687f3654b3c53636ca445e34deefd2251))
- **library:** evict whole subtree on folder events ([85df2fd](https://github.com/stefan-vatov/fragments/commit/85df2fd87e004440c0e994d01055b761b233e517))
- **library:** ignore out-of-order body reads when indexing ([136a793](https://github.com/stefan-vatov/fragments/commit/136a79365905f88faa289f2fb8176474dead56e2))
- **library:** keep the index correct when a title write fails after rename ([eb2415a](https://github.com/stefan-vatov/fragments/commit/eb2415afab9afcda2f12c9a90f0f3c4cfbeef404))
- **library:** nest slash-separated collection names instead of flattening them ([fbc9298](https://github.com/stefan-vatov/fragments/commit/fbc9298922b299eac9e7bf62388ef7fbe07e6a3d))
- **library:** propagate original vault errors instead of effect fiber failures ([5074eff](https://github.com/stefan-vatov/fragments/commit/5074efff478ec4bdb1977875a18769912e2a5416))
- **library:** split scalar frontmatter tags on commas only ([94de88d](https://github.com/stefan-vatov/fragments/commit/94de88defd38151e87ab879a53a245971e42d9a0))
- **library:** treat the fragment title, not the sanitised path, as the rename identity ([37608fc](https://github.com/stefan-vatov/fragments/commit/37608fcbd4ca3cf50361c9cd95fbb25b97a95135))
- **settings:** flush open drafts before changing the fragments folder ([c38edc1](https://github.com/stefan-vatov/fragments/commit/c38edc1b4cd89344244e97853606aa2b818ecc6d))

## [1.5.1](https://github.com/stefan-vatov/fragments/compare/1.5.0...1.5.1) (2026-10-24)

### Bug Fixes

- correct list spacing and add headless obsidian testing ([4482f32](https://github.com/stefan-vatov/fragments/commit/4482f32a959484a51ffc09983daf4102538c35ff))

# [1.5.0](https://github.com/stefan-vatov/fragments/compare/1.4.0...1.5.0) (2026-09-24)

### Features

- refine search and fragment controls ([5c45e50](https://github.com/stefan-vatov/fragments/commit/5c45e5064a23145ccff1d493c4b9ac1cb7369dc1))

# [1.4.0](https://github.com/stefan-vatov/fragments/compare/1.3.0...1.4.0) (2026-09-24)

### Features

- add shared fuzzy search across fragments ([77cb89e](https://github.com/stefan-vatov/fragments/commit/77cb89e69fe5f9f6d62d076165c1d39df1a5579b))

# [1.3.0](https://github.com/stefan-vatov/fragments/compare/1.2.0...1.3.0) (2026-09-24)

### Features

- add language picker and syntax highlighting ([2716aff](https://github.com/stefan-vatov/fragments/commit/2716aff892dfff839b406b9475abe6ba41e01e79))

# [1.2.0](https://github.com/stefan-vatov/fragments/compare/1.1.0...1.2.0) (2026-09-24)

### Features

- persist shared scratchpad in vault ([2aa3330](https://github.com/stefan-vatov/fragments/commit/2aa33301447edfae8df8e69d7d1fe5c261158603))

# [1.1.0](https://github.com/stefan-vatov/fragments/compare/1.0.3...1.1.0) (2026-09-24)

### Features

- add temporary shared scratchpad beside fragments ([0f8c117](https://github.com/stefan-vatov/fragments/commit/0f8c117b3ff4f6e2c44423ad3b1430a1fdd6b026))

## [1.0.3](https://github.com/stefan-vatov/fragments/compare/1.0.2...1.0.3) (2026-09-24)

### Bug Fixes

- keep fragment title and draft in sync on rename ([2978b1b](https://github.com/stefan-vatov/fragments/commit/2978b1b575ec8468c7020c859b0de6198e832806))

## [1.0.2](https://github.com/stefan-vatov/fragments/compare/1.0.1...1.0.2) (2026-09-24)

### Bug Fixes

- select snippet fonts from installed families ([c836115](https://github.com/stefan-vatov/fragments/commit/c836115e269ad45d2bfed0a489d050361bf1242e))

## [1.0.1](https://github.com/stefan-vatov/fragments/compare/1.0.0...1.0.1) (2026-09-24)

### Bug Fixes

- use Obsidian settings with folder suggestions ([03e6c59](https://github.com/stefan-vatov/fragments/commit/03e6c592679ee66a0b521b29b2701845ee383dd9))

# 1.0.0 (2026-09-24)

### Features

- add Fragments Obsidian plugin and BRAT releases ([26f5fbf](https://github.com/stefan-vatov/fragments/commit/26f5fbf85e5025a3d8558d631ce29682c8887e6d))
