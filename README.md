# 聖徳太子ゲーム

三つの単語を同時に聴き、四択から再生されなかった単語を当てるブラウザゲームです。正解する限り次の問題に進み、最初の不正解で挑戦終了です。連続正解数が記録になります。

10問ごとの関所では四つの単語が同時に鳴り、四択に含まれる唯一の鳴った単語を当てます。50問目からはランダムな伴奏が単語の再生に重なります。

初回は各問で再生でき、聴き直しは1ゲームで合計5回までです。毎回「3・2・1」のカウントダウンの後に音が鳴り、最後まで聴くと回答できます。答え合わせでは音源を何度でも聴き直せます。結果は1200×1200のPNGで保存できます。

- タッチ・マウス・TabとEnterで操作できます。回答可能になると数字キー 1〜4 でも選択できます。
- ゲームの状態はメモリ上に置きます。ログインは不要で、プレイ中に音声・画像・フォントを同じサイトから取得します。
- 連続正解数はゲーム内の結果です。医学的・科学的な測定には使用できません。

## 開発と検証

Node.js 24以上を使用します。配布音源は `public/audio/` にあるため、遊ぶだけならPythonやTTSのセットアップは不要です。

```sh
npm ci
npm run dev
npm test
npm run build
npx playwright install chromium firefox webkit
npm run test:e2e
```

Playwrightはビルド済みの `dist/` をテスト用サーバーの `/shotoku-challenge/` で配信します。Google Chromeのインストールが必要です。Microsoft Edgeがインストール済みなら `TEST_EDGE=1 npm run test:e2e -- --project=edge` でも実行できます。テスト内容、画面監査、容量の計測結果は [品質記録](docs/quality.md) にあります。

## 単語音声の試聴

ゲームと同じURLの末尾に `review.html` を付けると、現在出題に使われる音声を1件ずつ聴けます。スペースで再生、1でOK、2でNG、左右の矢印キーで移動します。途中の判定はブラウザに保存されます。「判定ファイルを保存」で書き出したJSONは、チャットへの添付や別ブラウザでの試聴再開に使えます。試聴ページの判定は出題データへ自動反映されません。

## GitHub Pages

GitHubリポジトリの **Settings → Pages → Build and deployment → Source** に **GitHub Actions** を指定します。`main` に反映するか、Actions の **GitHub Pages** から `main` を指定して実行すると、テスト・ビルドを経て公開されます。現行のOGP画像URLは `https://tanzyyy-dev.github.io/shotoku-challenge/` を基準にしています。別の公開先では `index.html` の `og:image` を変更してください。 [GitHub Pagesの公式手順](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)

## 素材の更新

Apple Siliconでの音声再生成にはPython 3.12、MLX、FFmpegを使います。初回のみモデルとコーデックをダウンロードします。

```sh
uv venv --python 3.12 .venv
uv pip install 'mlx-audio==0.6.8' 'fonttools[woff]' pillow
.venv/bin/python scripts/assets.py catalog
.venv/bin/python scripts/assets.py speech
.venv/bin/python scripts/assets.py music
.venv/bin/python scripts/assets.py check
.venv/bin/python scripts/audio-stats.py
```

- `content/words.txt` と `content/people.txt` は「分類｜表示名:読み」の形式です。分類と項目の区切りには半角 `|` を使い、項目同士は空白で区切ります。表示名と読みが同じときは表示名のみ記述できます。
- `content/music.txt` の各行は楽曲名、作曲者・年代、出典、単旋律の順に半角 `|` で区切ります。`C4` は中央のド1拍、`C4:2` は2拍、`R` は休符です。各楽曲の4音色を合成し、約6秒のモノラルMP3にします。
- ファイル名の連番は行内の順番も含めた登録順です。追加は原則末尾に行います。並べ替えや読みの変更をしたら、カタログを更新し、影響する音声を再生成します。`speech --part words --start 0 --limit 6 --force` のように範囲を指定できます。既存ファイルは通常スキップします。聞き取りの確認で変更した入力と生成条件は `content/speech-overrides.json` に記録しています。`model: standard` は同じIrodori-TTSの通常版を使い、`samples` がある素材は生成した発声を指定のサンプル区間で切り出します。
- `scripts/assets.py` の `VOICES` と `INTRO` が声質と字幕の原稿です。原稿を変更したら `catalog` と `speech --part intro --force` を実行します。音声は冒頭と末尾を整え、ピークとRMSを確認してから24kHz・40kbpsのMP3に変換します。
- `scripts/art.py` は原画2枚とNoto Serif JPのTTFからWebPとOGP用JPEGを作ります。フォントの日本語サブセットも素材の追加時に作り直します。

```sh
.venv/bin/python scripts/art.py court.png stage.png NotoSerifJP.ttf
.venv/bin/pyftsubset NotoSerifJP.ttf \
  --text-file=src/main.ts --text-file=src/result-image.ts --text-file=src/game.ts \
  --text-file=src/catalog.json --text-file=src/intro.json --unicodes=U+20-7E \
  --flavor=woff2 --output-file=public/art/court-serif.woff2
```

## 素材の出典

- 事前生成音声には **Irodori-TTS v4.1 Small MeanFlow FP16** のMLX版を使用。使用したチェックポイントは `db0263236d010d4beb6ca67c529f410a6f71d7554` です。一部の差し替え音声は通常版のチェックポイント `8be8d91091380115f1ac77aeb6604ed588d05372` を使います。6声とも文章で指定した架空の話者です。 [原モデルと利用条件](https://huggingface.co/Aratako/Irodori-TTS-v4.1-Small-MF) · [MLX変換モデル](https://huggingface.co/mlx-community/Irodori-TTS-v4.1-Small-MF-fp16) · [通常版のMLX変換モデル](https://huggingface.co/mlx-community/Irodori-TTS-v4.1-Small-fp16) · [音声コーデック](https://huggingface.co/Aratako/Semantic-DACVAE-Japanese-32dim)
- 楽曲は [各曲の原曲・出典](content/music.txt) に基づく単旋律を再入力し、Pythonで生成しています。日本で保護期間が満了していた原曲旋律を使用し、市販録音、歌詞、第三者の編曲音源は収録していません。 [文化庁の保護期間Q&A](https://www.bunka.go.jp/seisaku/chosakuken/hokaisei/kantaiheiyo_chosakuken/1411890.html)
- 書体は **Noto Serif JP**。配布物に [SIL Open Font License 1.1](public/art/OFL-NotoSerifJP.txt) を同梱しています。 [Noto Serif JP](https://github.com/google/fonts/tree/main/ofl/notoserifjp)
- 宮廷絵と舞台背景は本作向けのImageGen生成素材。使用画像、制作指示、検証結果は [品質記録](docs/quality.md) にあります。
