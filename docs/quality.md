# 品質記録

## 調査とデザイン

同質化の調査では、生成UIが既定の並びやコンポーネントに寄りやすいという観点を採用した。GDCの事例からは、世界観に沿う操作表現と操作の見つけやすさを同時に評価する方針を取った。 [Interrogating Design Homogenization in Web Vibe Coding](https://arxiv.org/abs/2603.13036) · [GDC「Immersing a Creative World into a Usable UI」](https://www.youtube.com/watch?v=ONYmBBZiBj8)

タイトルは人物の横顔・金の円・明朝体を大きく配置した。出題中は舞台と回答札で音を聴く操作と答える操作を分けた。波紋はどの選択肢とも結びつけず、再生中にだけ動かす。リザルトは得点を中心に据え、各問の内訳は下の答え合わせで開く。画面ごとの主操作は朱または金で示し、選択や正誤には形とテキストも使う。

Web Audioではユーザー操作の同期処理でコンテキストの再開を始める。音源は同一の時刻でスケジュールし、出題再生が最後まで終わったときだけ再生枠を消費する。タブ非表示・オーディオ中断時は再生を停止する。定位は補助に留め、各モードでモノラルの合成レベルも計測した。 [Web Audio API best practices](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices) · [AudioBufferSourceNode.start](https://developer.mozilla.org/en-US/docs/Web/API/AudioBufferSourceNode/start)

## 画像制作

組み込みImageGenを使い、生成画像に文字を入れず、UIとOGPの文字は書体から組んだ。元画像から作る手順は [制作スクリプト](../scripts/art.py) にある。

| 採用素材 | 最終の画像指示 |
| --- | --- |
| [宮廷絵](../public/art/court.webp) | 横長の飛鳥時代風の伝承画。右に笏を持つ太子の横顔と金の太陽、奥に人々と木造宮殿。左は見出し用の低コントラストの余白。墨、古金、朱、灰藍の日本画と繊維のある暗い和紙。文字、枠、ロゴを入れない。 |
| [舞台背景](../public/art/stage.webp) | 暗い朱の柱の間から霞んだ山と古い瓦屋根を望む、無人の木造宮廷の縁側。波紋を重ねる中央は開け、墨と鉱物顔料の粒子を宮廷絵と揃える。人物、文字、現代の備品を入れない。 |

宮廷絵では笏と袖の位置、横顔と冠、奥の人々、建物の屋根を拡大確認した。舞台絵では柱・欄干・床の透視と、波紋を重ねる領域を確認した。飛鳥の伝承を題材とする創作画として採用した。タイトル、舞台、リザルト用画像の日本語はブラウザ表示と保存PNGで確認した。

## 画面監査と是正

Chromiumで360×640、768×1024、1440×900、640×360をキャプチャして比較した。初回の画面では360×640の回答確定ボタンが約25pxはみ出し、縦向きタブレットで舞台が縦に細長くなった。小さい画面と横向きでは札を2列にし、縦向きタブレットでは舞台と回答欄を上下に組み直した。横向きでは進行表示と音量を同じ行に収めた。

| 観点 | 確認と変更 |
| --- | --- |
| アートの一貫性 | 宮廷絵、舞台絵、結果画像に墨・朱・くすんだ金と明朝体を使用。タイトルの端に置いていた重複する「飛鳥」を外し、絵と操作に視線を戻した。 |
| ゲームらしさ | 序のカメラ移動と字幕、四つの波紋、章替わりの短い転換を確認。語りの終了・スキップで「試練を始める」を表示する。 |
| 回答の見分けやすさ | 札に縦線と選択時の印を付けた。押せない間は「音を聴き終えると選べます。」を表示し、再生前後の回答可否を検証した。 |
| 構図・余白・書体 | 同じ舞台絵でも縦向きタブレットと横向きで配置を変え、4つの波紋と再生ボタンのまとまりを確認した。 |
| 文章・情報量 | 汎用の説明パネルを設けず、出題の指示、再生状態と残り回数、進行の表示に絞った。 |
| 画像品質 | 太子の顔、笏、宮殿の輪郭が幅360pxのトリミングでも残ることを確認。 |
| 反応と演出 | 再生中の波紋、未選択から選択への印と色の変化、章替わりの表示を操作して確認。アニメーション抑制設定に対応。 |
| サウンド | 事前生成音声の反復を波形で見つけ、単独の発声に切り直した。問題音は効果音を停止して4音源を再生する。 |
| モバイル操作 | 360×640の確定ボタンと横向きのはみ出しを修正し、ブラウザで主要ボタンの高さ44px以上と横スクロールの有無を検証。 |
| 共有画像 | 別レイアウトの1200×1200 PNGを生成。大きな得点と称号、下段のモード別3項目を、保存された画像で検査した。 |
| 定型UIの混入 | タイトル・出題・結果で役割に合う別の構成を使い、監査時に混入した装飾ラベルを除去した。 |

[通しプレイの9画面](screens/flow.jpg) · [スマートフォン・タブレット・横向きの修正前後](screens/responsive.jpg)

1. タイトルでメイン操作とスキップを確認した。
2. 序では語りの進行を3区間の字幕で追えた。
3. 出題開始時は全4択が見え、回答は再生完了まで無効だった。
4. 音楽の再生中は舞台が点灯し、再生と回答は無効だった。
5. 選択後は朱の札と印で選択が分かり、確定が使えた。
6. 全9問の終了後、得点と称号、モード別の成績を確認できた。
7. 答え合わせで自分の回答と正解を見比べ、実際の四音源を個別・同時に再生できた。
8. 保存した正方形PNGの日本語と得点の配置を確認した。
9. 再挑戦で新しい第1問と再生枠2回を確認した。

再監査で360×640の回答確定ボタンは画面上端から約543〜587px、640×360の横向きは約261〜305pxに収まった。音楽再生中の55フレームをローカルChromeで計測したところ、360×640と1440×900の両方でフレーム間隔の中央値は16.7ms、最大は16.8msだった。エミュレーション時のレンダリング計測で、モバイル実機の性能は未計測。

## テスト

| 環境 | 確認した範囲 |
| --- | --- |
| Node.js | 20,000プレイ、180,000問で生成条件と正解位置を検査。0〜9点の集計、回答確定状態、音源の実在も検証。 |
| Chrome・Edge・Firefox・Playwright WebKit | ビルドをサブパス配信し、語り完走・スキップ、4音源の開始時刻、全9問、答え合わせ、PNG保存、再挑戦、音源取得エラーと非表示イベントを模擬した中断からの復帰を検証。 |
| iPhone 13 / Pixel 7 エミュレーション | 同じ通し手順をWebKitとChromiumで検証。 |
| macOS Safari | アプリで全9問を回答し、同時・個別再生、1200×1200 PNGのダウンロード、再挑戦を確認。 |
| Chromeの画面寸法変更 | 360×640、390×844、430×932、768×1024、1024×768、1280×720、1440×900、1920×1080、640×360、844×390。主要操作の高さと横スクロールを検査。縦画面では確定ボタンの表示範囲も検査。 |

音源は1,353ファイルすべてをFFmpegでデコードした。発声の後半に反復が見つかった1,174ファイルを短縮し、文字起こしと波形の確認から単語・人物名の30ファイルを再生成した。補助文字起こしにはローカルWhisperを使用した。人の耳による全音源の試聴、音楽4曲を重ねたときの主観的な聞き分けやすさ、iOS Safari・Android Chromeの実機（OSによる音声中断やiOSの保存先までを含む）は未検証。今回の読み違い・ユーザー試聴報告による隔離と出題数は[音声再点検記録](audio-audit.md)にまとめた。

各モード400通り、計1,200通りを合成し、モノラルとステレオのピークを確認した。最大音量を想定したピークは単語0.3873、人物名0.3999、音楽0.2602（上限1.0）だった。ファイル単体の最大ピーク0.9126から計算した、全音源のピークが同時に揃った場合の上限も0.763未満だった。配布音楽は5.52〜6.25秒。

## 配信容量

1 MBは100万バイト。容量はローカルで測定し、PCM行は同じ最終波形を24kHz・16bit WAVで保存した場合の容量を算出した。

| 対象 | 元の容量 | 配布容量 | 削減率 |
| --- | ---: | ---: | ---: |
| 宮廷絵・舞台絵 | PNG 5.33 MB | WebP 0.407 MB | 92.4% |
| 日本語書体 | TTF 13.57 MB | WOFF2 0.246 MB | 98.2% |
| 全音声・音楽 | 補正前MP3 24.64 MB | MP3 10.73 MB | 56.5% |
| 全音声・音楽 | PCM換算 96.09 MB | MP3 10.73 MB | 88.8% |

圧縮前後を同じトリミングで比較し、笏の輪郭と舞台の欄干、空の階調が残ることを確認した。 [画像の比較](screens/compression.jpg)

初回画面の転送量は約657 kB（Chromeコールドロード、ローカルHTTP、ヘッダー込み）。初回画面では音源を取得しない。1プレイの音声は400通りで計測し、語り・効果音込みの中央値は約600 kB、10〜90パーセンタイルは約592〜612 kBだった。舞台絵の66 kBを含め、コールドロードから結果までの中央値は約1.32 MB。再生済み音源は24件まで保持し、次の問いの4ファイルを先読みする。静的素材は11.56 MB、ビルド成果物は11.63 MB。

<details>
<summary>ImageGenに渡した最終プロンプト</summary>

**宮廷絵**

> Historical-scene game key art, wide landscape 3:2. A museum-quality Japanese nihonga mineral pigment and ink painting on subtly fibrous black-brown washi, subdued antique gold, sumi ink, misty indigo gray, touches of cinnabar. Asuka-period court in early Japan as a legendary scene. On RIGHT third a dignified thoughtful Prince Shotoku inspired man from waist up in profile looking left, in black early court headdress, dark rust red court robes, holding a simple wooden shaku naturally with hands mostly covered by sleeves. Monumental amber sun disc behind his head. Lower edge and middle distance, tiny silhouetted court petitioners face him from a veranda with hazy tiled timber palaces and layered distant Yamato mountains. Leftmost 42 percent is subtly painted dark charcoal open negative space with only faint mist and hills, visually low contrast for HTML title. Readable distinct silhouette, not photorealism, rich yet controlled artisan brushwork and flecks of weathered gold, intentional asymmetric composition, dramatic chiaroscuro. Absolutely no words, calligraphy, borders, decorative mockup, letter forms or logo.

**舞台背景**

> Historical-scene game environment illustration wide 3:2, single image. A misty empty Japanese Asuka-era timber palace veranda looking toward the mountains under a subdued warm ochre late evening light. View from low inside the almost black ceremony hall between two dark vermilion timber columns along far left and far right, center horizon around 45 percent, far blue ash silhouette of mountains and a small ancient tiled roof very far away through fog. Composition unusually simple and dark throughout, with uncluttered broad space in its center where gameplay sound rings can overlay. Japanese nihonga flat mineral pigments and sumi ink on fibrous warm charcoal washi, faint iron-oxide rust, weathered antique gold, ash gray mist. Refined hand painted minimalist stage background, no people, no words, no graphics, no ornamental frame, no modern fixtures.

</details>
