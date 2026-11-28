# TwitchRaid

> 2026-08-28: るっかるんページの公開先をVercelの `https://rukalun-page.vercel.app/` へ移行しました。`!site`、配信中の定期Clip案内、twitchRaid側の旧互換ページはすべて新URLを案内します。
> 2026-08-26: `KeepDokployWslAlive` は、通常WSL shellからは読めるのにsystemd PID 1だけ `/mnt/e/GitHub/RukalunPage` が厳密に `Invalid argument` となるmount namespace不整合も監視します。60秒間隔の確認で2回連続した時だけ、試行時刻をWindows側へ永続化してから `Ubuntu-Backup` をterminateし、10秒待って次のloopでWSL/Docker/portproxyを再起動します。正常probe後だけ復旧成功を記録し、試行後15分は再terminateしません。mount元自体やPID 1 probeが別理由で失敗した場合は再起動せず待機します。
> 2026-07-26: AI会話の記憶基盤はAnythingLLMへ完全移行しました。旧SQLiteプロフィール記憶、mem0、旧Memory WebUIはランタイムから撤去済みです。管理画面は認証付きAnythingLLM標準UIをLAN内の `http://192.168.0.99:3220/` で使用します。全Twitchコメントは発言者を問わず台帳へ保存され、原文365日、配信要約・出典付き事実は無期限保持です。
> 配信終了時の知識化は8コメント単位で階層要約し、文書を持たないutility workspaceで各leaf/reduce呼び出しの専用session履歴をリセットします。配信知識専用clientだけtimeoutを最低180秒とし、通常の `!chat` timeoutは延長しません。生成済み要約・事実文書だけはchannel workspaceへ保存します。
> LAN UI設定時は旧WebUIが残した `0.0.0.0:3220` portproxyを先に削除し、`192.168.0.99:3220` だけを作成します。Windows Firewallも送信先 `192.168.0.99`・送信元 `192.168.0.0/24` に限定します。`KeepDokployWslAlive` は起動時に3220/3221の転送先を現在のWSL IPへ更新し、設定済みmappingのlistener欠落とWSL PID 1のcritical mount不整合を60秒間隔で自己修復します。
> 配信知識のleaf/reduce応答がJSON構文、schema、summary、source event IDのいずれかを満たさない場合は、同じutility workspaceで修復を1回だけ行います。修復後もschema・source event IDをローカルで再検証し、不正なら保存しません。

## セットアップ

### TypeScript版（v2.0）

```bash
npm install
npm run build
```

### PM2で起動（旧運用）
```bash
npm run pm2:start   # 起動
npm run pm2:stop    # 停止
npm run pm2:restart # 再起動
npm run pm2:logs    # ログ確認
```
- PM2プロセス名は本番運用に合わせて `twitchRaid` に統一しています

### ログ確認運用
- BotはサブPCで動かす運用のため、問題確認時はローカル作業PCのログだけでなく、必ずサブPC側のDokploy/Swarmログと `logs/bot_YYYY-MM-DD.log` を確認する
- Dokploy本番の `logs/bot_YYYY-MM-DD.log` は、2026-11-29以降コンテナの `/app/logs` をサブPCの `E:\GitHub\twitchRaid\logs\dokploy` にbind mountして残している（Dokploy mount `FGXvIgJCAkLsEVmzszLHE`）。以前はコンテナ内にしか無く、コンテナ削除と一緒に消えていた。`logs` 直下はPM2時代のログと日次ローテーションのaudit fileがあり、そのままmountすると保持数10件の設定で古いログが削除されるため、専用の `dokploy` サブフォルダにしている
- 捕まえられなかった例外（`uncaughtException`）と処理されなかったPromiseの失敗（`unhandledRejection`）は、スタックトレース付きで `💥 ... でプロセスを終了します` とログに書き、ファイルへの書き込みを最大3秒待ってから終了コード1で終了する（`src/utils/crash-handlers.ts`）。Swarmが再起動するので、停止の理由はこのログで確認する
- 2026-06-22の本番確認では、主要Swarmサービス（Bot、Memory WebUI、mem0、qdrant、Ollama、SearXNG）はRunningで、Memory WebUI/mem0/qdrant/SQLite整合性も正常。Bot serviceは一時的な確認コマンド投入ミスにより `rollback_completed` になっていたため、本番コンテナ内確認は `docker service update --args` ではなく `docker exec <container> ...` を使う
- `docker service inspect --pretty` はDokploy環境変数の秘密値を表示するため、ログ調査では使わない。必要な項目だけ `docker inspect --format` などで抽出し、APIキー、Token、Webhook、メモ本文、チャット本文を記録しない
- mem0検索・保存はfail-open運用。2026-07-02時点のサブPC本番は `CHAT_AI_MEM0_TIMEOUT_MS=6000`。以前の `2000` ではOllama `nomic-embed-text` のcold loadや保存処理が約3秒かかった時にBot側だけ `reason=failed` になることがあった。会話本体は継続するが、頻発する場合はembeddingモデルのプリウォーム/常駐を検討する
- 2026-06-20以降のサブPC本番はPM2ではなくDokploy管理。コンテナでは `.env` ファイルが無い場合があるため、DokployのEnvironment Variablesから渡る `process.env` も設定値として読む
- Dokployで `.env` が無い場合、Twitch token refresh後の更新値は既定で `/app/data/runtime.env` に保存し、次回起動時はDokploy環境変数より優先して読む。保存先を明示したい場合は `TWITCH_RUNTIME_ENV_FILE=/app/data/runtime.env` のように設定する
- DokployのEnvironment Variablesが誤って `TWITCH_CLIENT_ID` 1項目へ文字列 `\n` 区切りで連結された場合も、Botは起動時に個別キーへ復元して読む。正しく独立して設定された環境変数と `runtime.env` は連結ブロックより優先する。これは再発時の安全策であり、Dokploy DBとSwarm service側も1行1キーへ正規化して運用する
- Dokploy運用では `GIT_AUTO_UPDATE_ENABLED=false` を設定し、コンテナ内の自己 `git pull` / 定期再起動監視を止める。更新はDokployのデプロイで反映する
- 2026-11-29以降、DokployのtwitchRaidアプリ（`tZTEPPXj2qfOwAAPpdCmD`）は GitHub `jinwktk/twitchRaid` の `main` を取得元（`sourceType=git`）にし、リポジトリ直下の `Dockerfile` でビルドする（`buildType=dockerfile`）。`main` へpushすると、サブPCの監視タスク `DokployGithubAutoDeploy` がDokployのdeployを呼び、Dokployが `twitch-raid-apcz9n:latest` をビルドして入れ替える。手動でimageをbuild・pushする必要はない。このビルドではテストを実行しないため、push前にローカルで `npm test` を通す
- `.github/workflows/deploy.yml` は旧PM2運用向けの手動workflowとして残し、main pushでは起動しない。Dokploy移行後の本番反映はDokploy/Swarmサービス側で確認する
- サブPCのDokploy用ローカルregistryは `127.0.0.1:5050`。2026-11-28までは手動buildした `localhost:5050/twitch-raid-apcz9n:local` をDokployの `dockerImage` にしていたが、この方式ではpushしても旧imageが再起動されるだけで、11/8以降の変更が本番に入っていなかった。旧imageはregistryに残しており、取得元をdocker image `localhost:5050/twitch-raid-apcz9n:local` に戻せば切り替え前の状態へ戻せる
- 2026-06-21 17:35 JST時点のサブPCDokploy本番は revision `1a496cdfd4dbe5b1979d742fa4bff8e093d4175d` を反映済み。`CHAT_AI_MEM0_ENABLED=true` / `CHAT_AI_MEM0_ENDPOINT=http://mem0:8888` / `CHAT_AI_MEM0_USER_ID=rukalun` をDokploy envへ永続化し、実コンテナからself-host Mem0 OSSへ保存/検索probeが成功することを確認済み。Mem0 APIキー値は記録しない
- 2026-06-21時点のサブPCDokploy本番は revision `7bce437ec86986c5c013c7c488ff0666900af0d0` を反映済み。`!boom` / `!game` のアーカイブ配信取得は、Bot本番のTwitch client id/access tokenを使って Helix videos API を `Accept-Encoding: identity` の直fetchで20件ずつ取得する。実コンテナ上で `buildBoomSummary` が実Twitch APIから `analyzedVideos=2` を返すこと、起動ログが正常で `boom集計失敗` が出ていないことを確認済み
- Dokployコンテナから `/mnt/e/GitHub/RukalunPage` を見る場合、Windows側checkoutのCRLF差分だけで公開repoがdirtyに見えることがある。公開JSON publisherは追跡済みファイルの空白・改行だけの差分ならremote同期で破棄し、実内容の未コミット変更や未追跡ファイルは引き続き保護してスキップする
- DokployコンテナのようにGitのglobal `user.name` / `user.email` が未設定の環境でも公開JSONをcommitできるよう、Clip検索JSON publisherはcommit/amend時だけ `twitchRaid Bot <twitchraid-bot@users.noreply.github.com>` をauthor/committerとして明示する
- DokployコンテナからRukalunPageへpushするには、Dokploy環境変数に `CLIP_SEARCH_PUBLISH_GITHUB_TOKEN` を設定する。`GITHUB_TOKEN` / `GH_TOKEN` もfallbackとして読める。必要に応じて `CLIP_SEARCH_PUBLISH_GITHUB_USERNAME` も設定でき、未指定時は `x-access-token` を使う。トークンはGitコマンド引数へ入れず、fetch/push時のGit環境変数として渡す。GitHub HTTPS pushでtokenが無い場合は、同期後処理全体を例外にせず `github-auth-missing` として公開をスキップし、0件同期の再試行は公開最小間隔で間引く。同一プロセス内では初回だけWARN、2回目以降はINFOにする
- サブPC同等Dockerでテストする場合の基準情報は `internal-docs/SUBPC_DOCKER.md` を参照する。確認時点のBotコンテナは WSL2 `Ubuntu-Backup` 上の Docker Engine 29.6.0 / Swarm / Dokploy v0.29.8 で、`node:24-bookworm-slim`、Node.js v24.17.0、`/app/data` と `/mnt/e/GitHub/RukalunPage` のbind mountを使う
- Dokploy向けimageはリポジトリ直下の `Dockerfile` を正本にする。旧生成相当の `CMD ["npm", "run", "start"]` は停止時に `npm error signal SIGTERM` を出すため、最終起動は `CMD ["node", "dist/index.js"]` でnpmを介さない
- SQLiteキャッシュ系の調査では、サブPC側の `data/clips.sqlite` の作成状況と更新時刻も確認する

### 技術設計書
- Vercelで公開するClip検索画面の正本は別リポジトリ `C:\Users\mlove\Documents\GitHub\RukalunPage` の `index.html` です
- 現行TypeScript版 Twitch Bot の内部仕様書は `internal-docs/twitchraid-bot-zukan.html` に移動しています
- Clip検索画面は `RukalunPage/clip-search-data.json` を読み込み、Vercel上でタイトル/作成者名/ゲーム名検索できます。OGP/Twitter Card/JSON-LD、`RukalunPage/assets/rukalun/clip-search-og.png`、`RukalunPage/assets/rukalun` 配下のfavicon画像を使い、検索エンジンとSNS共有向けの公開情報を持たせています
- Clip検索画面は公開URLで使うため、画面上には仕様書、内部運用、JSON生成手順への導線を出しません
- twitchRaid側の `docs/index.html` / `docs/clip-search.html` / `docs/typescript-bot-spec.html` は `https://rukalun-page.vercel.app/` へ案内するだけの旧URL互換ページです
- RukalunPageの公開正本URLは `https://rukalun-page.vercel.app/` です
- Markdown設計資料は `internal-docs/ARCHITECTURE.md` / `internal-docs/COMMANDS.md` / `internal-docs/DESIGN_PATTERNS.md` / `internal-docs/TECH_STACK.md` / `internal-docs/SUBPC_DOCKER.md` に補助資料として残しています

### 直接起動
```bash
npm start           # ビルド済みを実行
npm run dev         # ts-nodeで開発実行
npm run perf:hot-paths # メンション検出・コメント風速・Clip SQLite選択の性能回帰を検証
npm run perf:anythingllm-ledger -- --baseline-module <変更前のanythingllm-ledger.js> # 合成台帳で旧新の結果と性能を比較
npm run docs:export-clips # data/clips.sqlite から公開Clip検索JSONを生成
# 本番反映例: node scripts/export-clip-search-data.mjs --out C:\Users\mlove\Documents\GitHub\RukalunPage\clip-search-data.json
# 必要時: node scripts/export-clip-search-data.mjs --enrich-from-twitch
```

### 環境設定
- `.env` に Twitch/Discord 認証情報と `LAST_STREAM_TITLE` を設定
- `.env` が無いDokploy運用では、`TWITCH_RUNTIME_ENV_FILE` を任意で指定できます。未指定かつ通常の `.env` が無い場合は `data/runtime.env` を使い、refresh済み `TWITCH_ACCESS_TOKEN` / `TWITCH_REFRESH_TOKEN` をコンテナ再作成後も再利用します
- Twitch認証は Bot 動作に必要な最小スコープのみ要求（`chat` / `shoutout` / `chat message delete` 系）。Botが使えるTwitchスタンプ一覧を取得する再認可では追加で `user:read:emotes` を要求します
- トークン検証時は 401 Unauthorized の場合のみ再取得を実行します
- 起動時の有効トークン検証と再取得成功時に、付与済みスコープ一覧を `[ECHO]` ログとして出力します
- 起動時と再取得時の `expires_in` をプロセス内で追跡し、keep-aliveはアクセストークン期限5分前に自動refreshします。期限情報が取れない場合の保険として従来の2時間ごとの定期refreshも残しています。これにより、起動時点で残り30分程度の短命tokenでも、2時間間隔を待って失効し `直近clip同期失敗: status=401` を繰り返す状態を防ぎます
- `user:read:emotes` を含む更新可能なユーザートークン取得にはTwitch OAuth Authorization Code Grantが必要で、`.env` の `TWITCH_CLIENT_ID` と正しい `TWITCH_SECRET_TOKEN` が必要です。`invalid client secret` が出る場合はTwitch Developer ConsoleでClient Secretを再発行し、`.env` へ反映してから再認可してください
- `SHOUTOUT_ADMIN_USERS` に `!shoutout` を実行できる追加ユーザーをカンマ区切りで設定できます（未設定時は `rukalun`）
- `TWITCH_CLIP_CACHE_DB_PATH` に `!clip` / `!myclip` / `!clipsearch` のクリップキャッシュ SQLite DB パスを設定できます（未設定時は `data/clips.sqlite`）
- `TWITCH_CLIP_RECENT_WINDOW_MINUTES` に直近Clip同期で毎分取り直す時間幅を分単位で設定できます（未設定時は `360` = 6時間）。Twitch側のClip一覧API反映が遅い場合は `720` や `1440` へ広げられます
- `TWITCH_GQL_CLIENT_ID` に Twitch GraphQL 用 Client-ID を任意設定できます（未設定時はTwitch Webの公開Client-IDを使用し、指定値が拒否された場合も公開Client-IDへフォールバック）
- `STREAM_SUMMARY_STATE_PATH` に配信まとめの再起動復元用JSONパスを設定できます（未設定時は `data/stream-summary-state.json`）
- `STREAM_SUMMARY_MAX_CLIPS` に配信まとめスレッドへ投稿する最大クリップ数を設定できます（未設定時は `10`）
- `CHAT_RECOMMENDATION_ENABLED=false` で配信中の定期おすすめコメントを停止できます（未設定時は有効）。`CHAT_RECOMMENDATION_INTERVAL_MINUTES` で投稿間隔を分単位で変更できます（未設定時は `60`）
- `DISCORD_BOT_TOKEN` と `DISCORD_SUMMARY_CHANNEL_ID` を設定すると、Bot APIで配信開始通知、クリップURL、終了まとめを投稿し、配信開始通知メッセージからDiscordスレッドを作成します。stateに開始通知IDが無い再起動・同一タイトル再配信でも、対象チャンネルのactive/public archivedスレッドと開始通知履歴を読み、完全一致する `配信まとめ - <配信タイトル>` の最新スレッドまたは実際に送ったEmbedタイトル/Twitch URLを持つ自Bot・設定Webhookの起点メッセージを再利用します。履歴を最後まで正常取得して一致が無い場合だけ新しい開始通知とスレッドを作ります。429・権限・通信・ページ上限などで履歴の完全性を保証できない場合は新規投稿せず再試行し、終了まとめとクリップも通常Webhookへ外出しません。Bot APIが確実に拒否した403だけ `DISCORD_WEBHOOK_URL` へフォールバックし、network/5xx/不正応答など投稿成否が不明な場合は次回履歴走査でorphanを回収します。履歴走査とBot message/thread作成は15秒で中断してbackoffへ入り、thread作成失敗後の再照合GETも同じbudgetを使い、429の `retry_after` を保持します
- `DISCORD_SUMMARY_WEBHOOK_THREAD_ENABLED=true` を設定すると、Webhookだけで `thread_name` によるスレッド作成を試します。この方式はDiscordのフォーラム/メディアチャンネルWebhook向けです。通常テキストチャンネルWebhookではDiscord側で拒否されるため、自動で通常Webhook投稿へフォールバックします
- `CLIP_SEARCH_AUTO_PUBLISH_ENABLED=true` を設定すると、直近Clip同期完了後に公開JSONを再生成し、差分があれば `CLIP_SEARCH_PUBLISH_REPO_DIR` の設定済み公開ブランチへcommit/pushします。RukalunPage分離後の既定値は `C:\Users\mlove\Documents\GitHub\RukalunPage` と、その配下の `clip-search-data.json` です。別パスで運用する場合だけ `CLIP_SEARCH_PUBLISH_REPO_DIR` と `CLIP_SEARCH_DATA_PATH` を指定します。公開前には公開repoで `git fetch <remote> <branch>` を行い、`git cherry -v <remote>/<branch> HEAD` でローカルだけのcommitを判定します。公開JSONだけを変更するBotの `Clip検索JSONを同期時刻更新` またはremote側に同等patchがある `-` commitだけなら `<remote>/<branch>` へ戻してから再生成します。ローカル未コミット変更や、`+` の非Bot開発commitがある場合は破壊せず自動公開をスキップし、ログに `protectedCommits` と `dropEligibleCommits` を出します。pushはcheckout branch名に依存しないよう `HEAD:<branch>` へ行います。新規/復活Clipが0件の同期も `CLIP_SEARCH_PUBLISH_MIN_INTERVAL_MS` ごとにexportを試しますが、`generatedAt` と `clipSync.recentSyncedAt` 以外に意味変更がなければファイルを書き換えずcommit/pushしません。再生数やタイトルなどの内容が変わった場合は、保存0件かつ無効化0件でも既存の公開経路を維持し、直前HEADが `Clip検索JSONを同期時刻更新` の場合だけ、そのBot同期commitをamendして `--force-with-lease` でpushします。新規/復活Clipまたは削除/非公開Clipの無効化があった場合は間隔内でも公開します。GitHub HTTPS pushで認証情報が無い場合は `github-auth-missing` としてスキップし、`CLIP_SEARCH_PUBLISH_GITHUB_TOKEN` / `GITHUB_TOKEN` / `GH_TOKEN` の設定を促すWARNログを初回だけ出し、同一プロセス内の2回目以降はINFOへ落とします。この場合も0件同期は最小公開間隔で再試行を間引きます。直前HEADがCodexなどの開発commitの場合や、Clip追加・復活・削除/非公開化がある同期では通常commit/pushします。未設定時の公開間隔は5分、remote/branchは `origin` / `main` です。Bot再起動時は既存JSONの `generatedAt` を読んで公開間隔を引き継ぎます
- サブPC運用では `E:\GitHub\RukalunPage` を `https://github.com/jinwktk/RukalunPage.git` のcloneとして用意してください。既存フォルダに `clip-search-data.json` だけがあり `.git` が無い場合、同期後処理で `fatal: not a git repository` になります
- `OLLAMA_SHOUTOUT_ENABLED=true` と継承できるモデルがある場合、Raid時にOllama `POST /api/generate` で1通のRaid挨拶文を生成してチャットへ送信します。モデルは `OLLAMA_SHOUTOUT_MODEL` が最優先で、未設定時は `CHAT_AI_MODEL`、さらに `OLLAMA_MODEL` を使います。サブPC本番は3キーを `gemma4:e4b-it-qat` に統一しています。AI生成文はTwitchチャット上限に合わせて500文字以内で、Raid元の配信内容をなるべく長めに紹介する方針で生成・整形します。`OLLAMA_BASE_URL` は未設定時 `http://127.0.0.1:11434`、`OLLAMA_SHOUTOUT_TIMEOUT_MS` は未設定時 `15000`、`OLLAMA_SHOUTOUT_KEEP_ALIVE` は未設定時 `30m` です
- `CHAT_AI_ENABLED=true` と `CHAT_AI_MODEL`（未設定時は `OLLAMA_MODEL`、さらに `OLLAMA_SHOUTOUT_MODEL`）を設定すると、通常チャットで `@にめいやボットくん` や `@nyme_ia2` のようにBotへメンションされた時だけOllamaでTwitchチャット1通の返信を生成します。短く済む時は短く、説明や文脈整理が必要な時は `CHAT_AI_MAX_RESPONSE_CHARS`（既定500）以内で複数文でも具体的に返す方針です。AIメンション会話ではBotは `るっかるん` 本人として振る舞い、一人称を必ず `私` に固定して、自称としての `俺` / `僕` とそのひらがな・カタカナ表記（助詞などを全カタカナで連結した表記を含む）をsystem/promptと送信前検査の両方で禁止します。違反した直接Ollama返信は一度だけ専用promptで再生成し、AnythingLLM返信は既存utility再生成へ回し、再生成後も違反する場合は送信しません。質問中と同一の語句・作品名を返信内で明示的に引用する場合、`下僕` など別の語に含まれる場合、または `僕ちゃん、` のように敬称と句読点で明確なユーザー表示名の呼びかけになっている場合だけ該当表記を維持します。`CHAT_AI_ENABLED` 未設定時は `OLLAMA_SHOUTOUT_ENABLED=true` かつ継承できるモデルがある場合だけ互換的に有効として扱い、明示的な `CHAT_AI_ENABLED=false` または `0` は常に無効化を優先します。`CHAT_AI_BASE_URL` は未設定時 `OLLAMA_BASE_URL` または `http://127.0.0.1:11434`、`CHAT_AI_TIMEOUT_MS` は未設定時 `8000`、`CHAT_AI_TIMEOUT_FALLBACK_REPLY` は未設定時 `今ちょっとAIが混み合ってるD！`、`CHAT_AI_KEEP_ALIVE` は `30m`、`CHAT_AI_MAX_RESPONSE_CHARS` はTwitchチャット送信上限に合わせて `500`、`CHAT_AI_COOLDOWN_SECONDS` は `5` です。`CHAT_AI_BOT_ALIASES` と `CHAT_AI_IGNORED_USERS` はカンマ区切りで、未設定時は `CHAT_AI_BOT_ALIASES=にめいやボットくん,nyme_ia2`、`CHAT_AI_IGNORED_USERS=nyme_ia2` を使います。英語やスラングの意味を聞かれた時だけ、質問文に含まれる英単語を引用表記として許可します。それ以外の英語一般語や英文例は従来通り修正・拒否対象です。性に関する用語の意味説明、性教育、恋愛相談、非露骨な軽い下ネタは、話題や単語だけで一律拒否せず短く非露骨に回答します。用語の意味を聞かれた時は最初の文で定義を説明し、質問を繰り返したり聞き返しだけで終わったりしません。露骨な性的描写や性的ロールプレイは生成しません。AIメンション会話の画像質問機能は廃止済みで、`CHAT_AI_STREAM_IMAGE_ENABLED` や `CHAT_AI_VISION_MODEL` が残っていてもTwitchライブプレビュー画像は取得せず、Ollamaへ `images` を送らず、常に `CHAT_AI_MODEL` のテキストモデルで処理します。`るっかるん` / `るっか` / `rukalun` の年齢質問は `!age` と同じBot内計算で固定返信し、居住地質問は個人情報として固定拒否するため、Ollamaや外部検索、記憶メモ注入には渡しません。Ollama timeout時は `reason=timeout` と `timeoutMs` / `elapsedMs` をログへ残し、fallback文が空でなければチャットへ送ります。`CHAT_AI_PROMPT_REPLY_LOG_ENABLED=true` を設定すると、Docker/DokployのConsoleには最終採用回答を `AI会話診断` / `質問` / `回答` の3レコードで要約し、構築済みpromptと生成replyの全文は日次ファイルだけへ保存します
- `CHAT_AI_CONTEXT_LENGTH` は既定4096、許容範囲512〜8192で、通常生成と英語修正生成の両方へOllama `options.num_ctx` として渡します。各AI依頼には同一の `requestId` を付け、コンテキスト準備ログでローカル記憶・mem0・初回検索の件数/理由/時間、Ollama性能ログで `total_duration` / `load_duration` / token数 / eval時間 / tokens-per-second / `done_reason` / HTTP実測時間を記録します。ログへ記憶本文やAPIキーは出しません。
- `CHAT_AI_PREWARM_ENABLED=true` にすると、Bot起動直後と `CHAT_AI_PREWARM_INTERVAL_SECONDS`（既定600秒）ごとに、AIメンション会話モデルへ `POST /api/generate` の空preloadリクエストを送り、tokenを生成せずOllamaの常駐期限を延長します。`CHAT_AI_PREWARM_PRIME_ENABLED=true` も設定した場合は、プロセス起動後の最初の接続時だけ、実際のAIメンション会話と同じsystem/prompt構造の固定非機密入力で1token生成し、初回実回答のprompt評価・生成初期化まで先に済ませます。Twitch再接続や定期cycleではこの重いprimeを繰り返しません。prewarmはチャット送信せず、`CHAT_AI_KEEP_ALIVE`（既定30分）を同じリクエストへ渡します。`CHAT_AI_MEM0_EMBED_PREWARM_ENABLED=true` と `CHAT_AI_MEM0_EMBED_MODEL=nomic-embed-text` も設定すると、生成モデルのprime完了後に埋め込みモデルへ `POST /api/embed` の固定非機密 `warmup` を送ります。さらに `CHAT_AI_MEM0_SEARCH_PREWARM_ENABLED=true`、ローカル記憶、self-host mem0が有効なら、起動時だけ固定queryでmem0 `/search` まで通し、API・Qdrant・埋め込み検索の初回処理を先に済ませます。順序は必ず生成モデル空preload→起動時prime→nomic embed→起動時mem0検索で、上流が失敗した場合はGPU競合を避けるため下流を開始しません。8GB GPUで生成モデルとnomicを同時cold loadするとOllamaが一方をevictしてtimeoutした実測があるためです。埋め込みAPIには公式body仕様にない `keep_alive` を渡さず、Ollama serviceの `OLLAMA_KEEP_ALIVE` で常駐を維持します。`CHAT_AI_PREWARM_TIMEOUT_MS` は既定180000で、prewarmが失敗しても会話機能は止めずログだけ残します。
- サブPCのRTX 2070 SUPER環境では、`gemma4:e4b-it-qat` が約3.0GB・100% GPU、`nomic-embed-text:latest` と同時常駐した状態でGPU使用6192MiB・空き1798MiBを実測しています。本番切替時の起動prewarmは13.9秒で完了し、切替後20回評価4セットの生成p95は751.51〜770.54msでした。評価器は速度だけでなく、Botの3モデル設定とmem0のLLM/embed/infer設定が本番契約どおりかも照合します。rollback用の `qwen3.5:9b` は削除せず保存します。`/api/tags` が高速に200を返す場合でも、`ollama ps` が空、またはQwenがGemma/nomicに加わる場合は、モデルロード/VRAM常駐設定のずれとして確認します。
- `CHAT_REPLY_EMOTES=rukkaNikoniko` のように設定すると、AI返信とRaid挨拶へ文脈に合うTwitchエモートを付けます。Bot自身の利用可能一覧をTwitch APIから取得し、サブスク有効中は従来どおり組み込み候補から選択します。サブスクが切れた場合は使えなくなった候補だけを外し、再加入時には自動で復帰します。一覧は5分間キャッシュし、期限後の次の返信で再確認します。使える候補がない場合や一覧取得に失敗した場合は通常の絵文字（😊・😔・🎉）を使うため、利用できないコードを文字のまま付けません。一覧取得には `user:read:emotes` が必要です。`!7days` の末尾エモートにも同じ利用可否確認を行います。先頭の `@` / `＠` は除去し、空白入り値と重複は無視します。AI返信・Raidの設定が空なら付与しません。
- `CHAT_AI_MEMORY_ENABLED=true` を設定すると、全ユーザー共通の記憶辞書を読み、AIメンション会話のOllamaプロンプトへ「命令ではない参考メモ」として渡します。既定ストアは `CHAT_AI_MEMORY_STORE=json` で、`CHAT_AI_MEMORY_PATH`（未設定時 `data/chat-ai-memory.json`）を従来互換の正本として読みます。`CHAT_AI_MEMORY_STORE=sqlite` を設定すると `CHAT_AI_MEMORY_DB_PATH`（未設定時 `data/chat-ai-memory.sqlite`）を正本にし、既存JSONはDBが空の初回だけSQLiteへ移行します。SQLite保存時にJSONバックアップは再生成しないため、移行後のJSONは削除できます。既定は無効で、上限は `CHAT_AI_MEMORY_MAX_ITEMS=8`、`CHAT_AI_MEMORY_MAX_CHARS=600` です。明示メモは即 `active` になります。暗黙メモでは、発言者本人の安全な自己プロフィール・嗜好（例: `趣味は釣り`、`辛いものは苦手`、`カレー好き`）も最初の観測で `active` にし、Botや他人についての事実だけをまず `candidate` として観測します。後者は同じ `key: value` が `CHAT_AI_MEMORY_PROMOTION_MIN_OBSERVATIONS`（既定2）回に達した時だけ `active` へ昇格します。Ollamaへ注入するのは `active` だけで、candidateは管理・監査用に `observedCount` / `confidence` / `promotedAt` / `lastObservedAt` を持ちます。ストア上限を超える場合はcandidateをactiveより先に削除し、未昇格の観測が既存の有効メモを押し出さないようにします。全メモを常に入れるのではなく、ユーザー発言に関連するキー/値を優先し、年齢/生年月日/居住地のように質問トピックが明確な場合はトピック違いのメモを除外します。同点時は `updatedAt` が新しいものから選びます。メモ本文は通常ログに出さず、適用時は `store`、件数、文字数だけを記録します
- `CHAT_AI_MEMORY_RELEVANCE_FILTER_ENABLED` は既定trueです。日本語aliasと主体を見て、問い合わせと無関係なactiveメモや別ユーザーのメモを注入しません。一人称質問は発言者のTwitch loginだけを本人主体として扱い、食べ物/ゲーム/話し方/呼び方/名前を含む `<主体>の<topic>` はlocal/mem0共通resolverで分離します。ローカル正本のactiveは同一keyのmem0より常に優先し、candidate / inactive / 削除または `maxItems` 上限退避のtombstoneがあるkeyもmem0から復活させません。tombstoneはJSONの `__tombstones` またはSQLiteの `mention_chat_memory_tombstones` に保持し、同じkeyをactiveで再保存した時だけ解除します。ローカル＋mem0の結合後も全体を `CHAT_AI_MEMORY_MAX_CHARS` 内へ行単位で収めます。緊急rollback時だけfalseにすると旧ローカルrankへ戻せます。
- `CHAT_AI_MEM0_ENABLED=true` と `CHAT_AI_MEM0_ENDPOINT=http://mem0:8888` を設定すると、self-host Mem0 OSS REST APIを使う任意の補助記憶を有効化します。費用を絶対に発生させない方針のため、Mem0 Platform SDKやhosted APIは使わず、`https://api.mem0.ai` / `https://app.mem0.ai` はコード側で拒否します。サブPC本番はSUB AI Services内に `mem0` と `qdrant` を公開ポートなしで置き、`mem0` は `mem0ai==2.0.7` のOSSライブラリ、Qdrant、Ollama `nomic-embed-text:latest` だけで動きます。保存内容はBot側で安全抽出済みの `key: value` なので、mem0保存時は `infer:false` を送ってmem0側の追加LLM抽出を走らせません。通常会話時はmem0のsemantic search結果を参考メモとしてOllamaプロンプトへ混ぜますが、ローカルJSON/SQLite正本に同一 `key: value` または同一キーがあるmem0行は除外し、正本メモを優先します。明示メモは保存成功時にミラーし、暗黙メモは発言者本人プロフィールの初回 `active` 化、またはBot・他人についてのcandidateが `active` へ昇格した時だけ同じ `key: value` をself-host Mem0 OSSへミラーします。candidateのままではミラーしません。既定は無効で、`CHAT_AI_MEM0_ENDPOINT` 未設定なら接続しません。`CHAT_AI_MEM0_API_KEY` / `MEM0_API_KEY` はself-hostサーバの `X-API-Key` 用です。既定値は `CHAT_AI_MEM0_USER_ID=rukalun`、`CHAT_AI_MEM0_AGENT_ID=twitchRaid`、`CHAT_AI_MEM0_APP_ID=twitchRaid`、`CHAT_AI_MEM0_TIMEOUT_MS=1200`、`CHAT_AI_MEM0_MAX_RESULTS=3`、`CHAT_AI_MEM0_MAX_CHARS=600` です。サブPC本番では `CHAT_AI_MEM0_TIMEOUT_MS=6000` にしています。mem0のAPI失敗、timeout、endpoint未設定はfail-openで通常返信を継続し、ログには本文やAPIキーを出さず件数/文字数またはreasonだけを記録します
- mem0検索は `CHAT_AI_MEM0_MIN_SCORE`（既定0.5）をself-host wrapperへ `threshold` として渡し、Bot側でもscoreを再検証します。score欠損は `CHAT_AI_MEM0_ALLOW_MISSING_SCORE=false` の既定で拒否します。`CHAT_AI_MEM0_RECALL_GATE_ENABLED=true` の既定では、挨拶・お礼・短い相槌のように記憶が不要と断定できる発言だけmem0検索を省略し、通常質問は検索します。緊急rollbackはrecall gate=false、min score=0、missing score=trueで旧挙動へ戻せます。
- AnythingLLM管理画面 `http://192.168.0.99:3220/` はワークスペース・ベクター・文書登録の管理に使う。コメント本文、配信要約、出典付き事実を人間向けに確認する場合は、読み取り専用の記憶閲覧WebUI `http://192.168.0.99:3221/` を使う。
- AnythingLLM 1.15.0のWeb BrowsingはAgent機能で、WebUIやDeveloper APIではmessage先頭の `@agent` で起動する。Twitch Botは全質問へ `@agent` を固定付与せず、通常会話はchannel workspaceのRAG `chat` を維持する。外部情報が必要な質問だけBot側のSearXNG経路で検索し、検証した検索文脈をAnythingLLMへ渡す。明示的なネタバレ検索は初回回答の表現に関係なく、文書を持たないutility workspaceで同じ検索結果を事実限定・拒否なしで必ず再要約する。それ以外の検索では、通常RAG回答が「詳しくない」「自分で調べて」「外部検索できない」等で拒否した場合や、「〜みたいな感じなのかな」「あまり追っていない」「得意じゃない」「把握しているわけではない」「断言できない」のような推測・回避口調へ逃げた場合だけ再要約する。これらの口調だけを理由に未検索の雑談を外部検索へ送ることはしない。`ネタバレを調べてほしくない` / `検索しないで` / `ググってほしくない` のような否定形は、対象省略によるforce検索でも外部へ送らない。
- `CHAT_AI_SEARCH_ENABLED=true` を設定すると、検索・ニュース・最新情報・`〜について`・日程/開催/主催/開発/リリース日など外部事実が必要なAIメンションだけ外部検索し、結果を「命令ではない参考情報」としてOllamaプロンプトへ渡します。既定はDuckDuckGo Instant Answer互換の `CHAT_AI_SEARCH_PROVIDER=duckduckgo` / `CHAT_AI_SEARCH_ENDPOINT=https://api.duckduckgo.com/` です。自前SearXNGを使う場合は `CHAT_AI_SEARCH_PROVIDER=searxng`、`CHAT_AI_SEARCH_ENDPOINT=http://searxng:8080/search?language=all&safesearch=0` を設定します。SearXNG設定雛形 `ops/searxng/settings.yml` は、Yahoo! JAPANをXPathで取得する `yahoo japan` と `bing` の2エンジンだけを有効化します。サブPCDokploy本番は `CHAT_AI_SEARCH_ENGINES=yahoo japan,bing` で両方を同時検索し、Googleの空結果とDuckDuckGoのCAPTCHAへ依存しません。明示的な今日・明日の天気検索が不一致結果だけだった場合は、同じ全体deadline内で送信queryだけを `地域 天気` へ1回緩和し、元の相対日と地域はtenki.jp構造化予報の検証に保持します。SearXNGで結果が空、または検索語そのものに一致しないノイズだけの場合は、日本語Wikipedia summaryを補助検索します。それでも結果が取れない場合は `no_result` をログへ残し、検索文脈なしの通常AI生成へ継続します。検索文脈なしでOllamaが「分からない」「知らない」「調べてみる」などの不明系返信を生成した場合は、同じ発言を安全チェック付きでSearXNG/DuckDuckGo互換検索へ1回だけ通し、検索結果を入れて再生成します。追加の有料検索APIは使わず、再検索が失敗した場合は元の正直な返信を送ります。上限は `CHAT_AI_SEARCH_TIMEOUT_MS=2500`、`CHAT_AI_SEARCH_MAX_QUERY_CHARS=120`、`CHAT_AI_SEARCH_MAX_RESPONSE_BYTES=65536`、`CHAT_AI_SEARCH_MAX_RESULTS=3` です。比較検索の複合query、個別query、Wikipedia補助を含む全処理で同じtimeout上限を共有します。検索語は `るっかるんについて調べて` なら `るっかるん rukalun` のように軽く正規化・alias補完してから送信します。充電時間を尋ねる質問も初回から検索対象にし、`アップルウォッチの充電時間って何時間かかる？` は会話的な末尾を除いて `Apple Watch 充電時間` へ正規化します。`地震の最新情報を教えて` のような自然な最新情報依頼は `地震 最新` へ正規化し、対象語と `最新` の両方があるSearXNG結果だけを採用します。`!chat タン塩？塩タン？` に続く `!chat 調べて？` や `!chat どっちが正しいのか調べてほしい` のような対象省略検索では、同じ依頼者による安全な直前のAI会話発言だけを検索対象へ使い、会話履歴と検索結果の両方を回答promptへ渡します。別の視聴者の通常コメントは検索語へ使いません。短い `A？B？` 形式は比較意図を補って `A B 違い` として検索しますが、`発売日はいつ？価格はいくら？` のような別々の情報質問には追加しません。複合比較検索に一致する結果がない場合は両対象を個別に並行検索し、両方の安全な検索結果が揃った時だけ結合して回答promptへ渡します。正常応答で片方でも適切な結果がなくても通常生成へ進み、通信失敗も `failed` として通常生成へfail-openします。`森のくまさんの替え歌を調べて、うたって` のように検索指示の後へ別の依頼が続く場合は、読点より後を含めず、検索対象を `森のくまさん 替え歌` として送ります。`歌って` だけでなく `曲を作って` / `歌詞を書いて` も歌唱依頼として扱い、既存歌詞を推測・転載しない短いオリジナル歌詞を `【歌】` から始めて返します。生成結果が説明や追加質問で終わり `【歌】` から始まらない場合は成功扱いせず、歌詞専用promptで1回だけ再生成します。URL、メール、電話番号、token/API key/password系を含む検索語は送信しません
- 「今日／明日は何の日？」「今日なんの祝日？」は、初回から日本時間の対象日を確定して検索します。検索結果も対象日と照合し、記念日と日本の国民の祝日を区別して回答します。同じ依頼者が「調べて」と続けた場合は、元の暦質問を回答生成にも明示します。
- 分からない事実は、`CHAT_AI_SEARCH_ENABLED=true` の場合に基本的に無料検索で確認します。「知らない」「覚えていない」「初耳」「自信がない」「確信がない」などの不明回答から、安全な元の質問で1回だけ検索し、確認できた情報があれば回答し直します。AnythingLLMの再回答は専用セッションを使い、過去の雑談に引っ張られないようにします。秘密情報を含む入力は外部へ送りません。検索結果なし・通信失敗・再回答の失敗時は推測で補わず、元の回答を維持します。
- 初回のmem0検索と外部検索は並行開始します。検索候補の通信失敗は `failed`、正常応答だが適切な結果がない場合は `no_result` として記録します。どちらも検索文脈なしの通常AI生成へ進みます。SearXNGの不一致ノイズをWikipediaで補完できなかった場合も、元のノイズへ戻さず `no_result` にします。
- `CHAT_AI_AUTO_LEARN_ENABLED=true` を設定すると、「覚えて」「記憶して」「メモして」「忘れないで」を含む自然な記憶依頼をBot側メモへ保存します。これはモデル重みの学習ではありません。`私はカレーが好きって覚えて`、`趣味は釣りって覚えといて`、`辛いものは苦手ってメモして`、`るっかの好きなゲームはVALORANTって覚えて` のような自然文を安全抽出して正規化します。`覚えて: key=value` や `メモして key: value` も互換形式として使えますが必須ではありません。`覚えといてください` / `覚えとけ` / `記憶しといて` / `メモっといて` のような口語の依頼も、明示メモとしてOllamaへ送らず処理します。誰の何か判断できない `43歳って覚えて` のような曖昧な依頼では、key=value形式を要求せず、誰のどんなことか自然な文章で教えてもらう固定返信を返します。`CHAT_AI_MEMORY_STORE=sqlite` ではSQLiteへ保存し、`CHAT_AI_MEMORY_PATH` のJSONは初回移行元としてだけ読みます。保存できるユーザーは `CHAT_AI_MEMORY_WRITER_USERS` のカンマ区切りリストで、未設定時は `rukalun` だけです。`CHAT_AI_MEMORY_WRITER_USERS=all` の場合は全ユーザーが保存できます。保存リクエストはOllamaへ送らず、成功時は固定で `覚えたD！` と返し、通常AI会話のクールダウンも消費しません。`!chat 覚えて: ...` や `!chat ...って覚えといて` のコマンド検出ログは `[memory-request]` に伏せます。保存は `CHAT_AI_MEMORY_ENABLED=false` でも行えますが、Ollamaプロンプトへ注入されるのは `CHAT_AI_MEMORY_ENABLED=true` の場合だけです。既定上限は `CHAT_AI_AUTO_LEARN_MAX_KEY_CHARS=40`、`CHAT_AI_AUTO_LEARN_MAX_VALUE_CHARS=120`、`CHAT_AI_AUTO_LEARN_MAX_ITEMS=50` で、保存時はURL、メール、電話番号、token/API key/password系、本名/住所/誕生日などの個人情報キー、予約キー `global` / `users` / `__meta`、プロンプト注入系の文面を拒否します
- `CHAT_AI_IMPLICIT_MEMORY_ENABLED=true` を追加すると、明示的に「覚えて」と言わない通常AIメンションでも、返信送信に成功した後で安全な短文だけをルールベース抽出します。`私はカレーが好き`、`私は社会人だよ`、`趣味は釣り`、`辛いものは苦手`、`カレー好きなんだよね` のような発言者本人の安定した自己プロフィール・嗜好は、最初の観測で `active` にします。`るっかは43歳`、`るっかの好きなゲームはVALORANT` のようなBotや他人についての事実はcandidateとして観測し、既定2回の再観測後だけactiveへ昇格します。疑問文、依頼文、今日/今週/最近/今だけなどの一時情報、否定・伝聞を含む文、`これ好き` のような指示語だけの嗜好、第三者の発言に見える曖昧な好悪文、会話の打ち切りや勝ち負けなどの一時反応、なぞなぞ、Twitchエモート混じりのBot返答、秘密情報、個人情報、プロンプト注入文は保存しません。一人称の一般属性は発言者名へ正規化しますが、`私は43歳だよ` や `私は大阪在住` のような年齢・生年月日・居住地系は保存しません。暗黙保存は追加のOllama呼び出しや追加prompt生成を行わず、チャット返信後に非同期で実行します。保存権限と上限は `CHAT_AI_AUTO_LEARN_ENABLED` / `CHAT_AI_MEMORY_WRITER_USERS` / `CHAT_AI_AUTO_LEARN_MAX_*` と同じです。candidateはOllamaやmem0へ出さず、activeになったメモだけを関連取得とmem0ミラーの対象にします
- `CHAT_AI_COMMENT_MEMORY_ENABLED=true` を追加すると、`!chat` やBot宛てメンションではない通常の配信コメントも、チャット返信やOllama呼び出しを行わず非同期で読みます。既定は無効です。保存するのは通常コメント本文そのものではなく、抽出済みの `key: value` だけです。対象は `私はカレーが好き`、`趣味は釣り`、`辛いものは苦手`、`カレー好き` のような発言者本人の安定した自己紹介・嗜好と、`るっか` / `るっかるん` / `rukalun` / `にめいや` / `にめいやボットくん` / `nyme_ia2` など既知対象の安定事実に限定します。本人プロフィールは最初の観測でactiveにし、既知対象の事実はcandidateとして同じ事実が `CHAT_AI_MEMORY_PROMOTION_MIN_OBSERVATIONS` 回に達した時だけactiveへ昇格します。質問、依頼、一時的な近況、否定・伝聞、なぞなぞ、会話打ち切り、悪口、Twitchエモート混じり、URL、メール、電話番号、token/API key/password、プロンプト注入、一人称の年齢・生年月日・居住地は保存しません。保存権限とストアは `CHAT_AI_AUTO_LEARN_ENABLED` / `CHAT_AI_IMPLICIT_MEMORY_ENABLED` / `CHAT_AI_MEMORY_WRITER_USERS` / `CHAT_AI_MEMORY_STORE` に従います。active化した時だけself-host mem0へも `infer:false` でミラーします。`CHAT_AI_COMMENT_MEMORY_MAX_ENTRIES_PER_MESSAGE` は既定 `2`、`CHAT_AI_COMMENT_MEMORY_DEDUP_TTL_SECONDS` は既定 `21600` で、同一 `sourceUser/key/value` のmem0重複保存を6時間抑制します
- thinking対応モデルでも短文Bot用途で空応答にならないよう、通常チャットAIとRaid挨拶文のOllama生成リクエストにはトップレベル `think:false` を付けます。サブPC本番では `OLLAMA_MODEL=gemma4:e4b-it-qat` を共通モデルとして設定し、`CHAT_AI_MODEL` と `OLLAMA_SHOUTOUT_MODEL` も同じ値へ揃えます

## 技術スタック
- **ランタイム**: Node.js 22.5+（`node:sqlite` を使用）
- **言語**: TypeScript 5.7
- **Twitchライブラリ**: @twurple/api, @twurple/auth, @twurple/chat
- **ログ**: winston + winston-daily-rotate-file
- **プロセス管理**: PM2（プロセス名: `twitchRaid`）
- **旧Python版**: `main.py` などは過去資産・互換テスト用に残存。現行運用と仕様書の正本はTypeScript版

## コマンド一覧

| コマンド | 説明 | 備考 |
|---------|------|------|
| `!help` | 主要コマンド一覧をチャットに表示 | 返信文頭に `!` を付けて読み上げ回避、権限不要、クールダウンなし |
| `!age` | 年齢を表示 | |
| `!goods` | グッズ販売ページのURLを表示 | [booth.pm](https://rukalun.booth.pm) |
| `!7days` | 7 Days to Die用のチャネポ案内と画像アルバムURLを表示 | `7DAYS持ってるチャネポでリスナーさんも色々出来るので遊んでみてね https://imgur.com/a/w9Y9GbN` ＋ 利用可能な `rukkaEeeee`、利用できない場合は `😊` |
| `!die` | 7 Days to Die用の固定セリフを表示 | `簡単に死んでたまるかッ🧟` |
| `!work` | お仕事の見送り固定セリフを表示 | `るっかるん、今日もお仕事気を付けて、いってらっしゃい` |
| `!pvp` | 今日と明日のフロントラインルールを表示 | 2026-04-29 JST基準の8日周期を毎日0:00 JSTに切替。返信は `今日のフロントライン：正式ルール名 / 明日：正式ルール名`。ローテーションは[FFXIV フロントライン カレンダー](https://ffxiv-frontline-calendar.tuyurukai.info/)を参照 |
| `!site` | Clip検索サイトのURLを表示 | [rukalun-page.vercel.app](https://rukalun-page.vercel.app/) |
| `!x` | XアカウントのURLを表示 | [x.com/rukalunlol](https://x.com/rukalunlol) |
| `!youtube` | YouTubeチャンネルのURLを表示 | [is.gd/rukalun_youtube](https://is.gd/rukalun_youtube) |
| `!定期テスト` | 定期案内3種類を即時送信 | 配信者・モデレーター・設定管理者のみ |
| `!game` | ランダムなゲーム候補を表示 | Twitchに残っている過去アーカイブVODで配信したゲームからランダム、権限不要、クールダウンなし |
| `!weight` | ランダムな体重を表示（15〜200kg） | ネタ枠 |
| `!height` | ランダムな身長を表示（120〜220cm） | ネタ枠 |
| `!mood` | 今日の気分をランダム表示 | 15種類からランダム |
| `!menu` | 今日のおすすめメニューをランダム表示 | 170種類からランダム |
| `!chat <メッセージ>` / `!chat 画面見て [質問]` | AIに質問する。配信画面や音声を確認してほしいときは `!chat 画面見て` | 通常はテキストで返信。映像は配信中かつ動画機能が有効な場合に利用可能 |
| `!clip` | 過去のクリップをランダム表示 | 30分クールダウン（特別ユーザー除外） |
| `!myclip` | 自分が作成したクリップをランダム表示 | 30分クールダウン（`!clip`とは独立） |
| `!clipsearch <キーワード>` | Clipタイトル/作成者名/ゲーム名から過去クリップを検索して1件表示 | SQLiteキャッシュ検索、クールダウンなし |
| `!manga` | DLsiteの男性向けコミック・女性向け日間ランキングを合わせた候補から、`るかにゃんこ読書📖おすすめ rukkaEeeee 作品名 URL` を表示 | 常時利用可能。一般ユーザー共通で1時間に1回、`MANGA_SPECIAL_USERS` は無制限。7.5秒後自動削除 |
| `!mangaadmin <ユーザー名>` | 指定ユーザーのMangaリキャスト免除を付与・剥奪（同じコマンドで切替） | 配信者 / モデレーター / `CLIP_SPECIAL_USERS` のみ。`@ユーザー名` も可。再起動後も保存 |
| `!reset` | `!clip`・`!myclip`・`!manga` のリキャストをまとめて解除 | `CLIP_SPECIAL_USERS` のみ。予約済みのリキャスト復帰通知も停止 |
| `!shoutout <ユーザー名>` | 指定ユーザーへ手動 shoutout を実行 | broadcaster / mod / `SHOUTOUT_ADMIN_USERS` のみ |
| `!speed` | コメント風速を表示（直近60秒＋配信全体平均） | コマンドは計測対象外 |
| `!commentcount` | 配信開始からの累計コメント件数を表示 | 再起動後も引き継ぎ |
| `!boom [日数]` | 指定期間（省略時30日）で1時間以上遊んだゲーム別トータル時間と総配信時間を表示 | 日数は1〜60の整数、VODチャプター情報を集計 |
| `!streamnotify` | 現在の配信開始通知をDiscordへ手動送信 | broadcaster / mod / `SHOUTOUT_ADMIN_USERS` のみ |

コマンドはBot dispatcher経由で検証し、外部副作用が大きい `!shoutout` と `!streamnotify` は権限拒否・usage・offline応答で確認しています。`!pvp` は固定JST日時、`!clip` / `!myclip` / `!clipsearch` はSQLiteキャッシュ、`!chat` はAI生成スタブ、`!boom` / `!game` はHelix identity fetchスタブを使います。`!manga` の1時間境界と `!reset` の権限・解除・通知停止も、実チャット送信なしで検証します。

## 定期おすすめコメント
- 配信中のみ、配信開始から1時間後に最初のおすすめコメントを投稿し、それ以降は既定1時間ごとに1通ずつ投稿する。起動直後や配信開始直後には即投稿しない
- 投稿文は読み上げ対象にしてよいため先頭に `!` を付けず、配信開始からの経過時間を入れて次の3種類をローテーションする

```text
【定期】配信開始から1時間経過しました。るっかるんのClip検索サイトはこちら！→ https://rukalun-page.vercel.app/
【定期】配信開始から2時間経過しました。るっかるんのグッズはこちら！→ https://rukalun.booth.pm
【定期】配信開始から3時間経過しました。るっかるんのYouTubeもチャンネル登録してね！→ https://is.gd/rukalun_youtube
```

- 送信失敗時はローテーション位置を進めず、次回の定期処理で同じコメントを再試行する。送信中に次の45秒キープアライブが来ても重複送信しない
- Bot再起動時に配信中stateを復元した場合は、配信開始時刻から見た直近の1時間境界へ送信基準を揃え、停止中の過去分をまとめて送らない
- 管理者用の `!定期テスト` は、配信状態や自動定期設定に関係なく3種類を即時送信する。経過時間は付けず、自動定期の次回時刻とローテーション位置も変更しない。配信者、モデレーター、`SHOUTOUT_ADMIN_USERS` の設定管理者だけが実行できる

## AIメンション会話

「どっちか決めて」「おすすめを1つ選んで」のような選択依頼には、具体的な候補を1つ答えます。「〇〇」などの仮置きや、選ばずに他の人へ判断を任せる回答は採用せず、一度だけ修正生成します。修正後も条件を満たさない場合は送信しません。

「１つピックアップして」「ひとつ選んで」「どれか決めて」のような短い追質問は、同じ依頼者の直前のAI会話を引き継ぎます。一人称などの規則違反で修正生成へ進んだ場合も、この文脈を渡します。新しい話題や別の視聴者の選択依頼は引き継ぎません。

「バーキンのメニューでおすすめをどれか決めて」のような店名付きのメニュー選択は、外部検索が有効なら「バーガーキング メニュー」のように検索します。検索結果が見つかった場合は、その結果を使って候補を選び、無関係な過去の配信文書を回答へ混ぜません。同じ依頼者が続けて「１つピックアップして」と尋ねた場合も、この検索対象を引き継ぎます。検索無効・結果なしの場合は通常のAI会話へ進みます。

回答前にAnythingLLMへ反映しきれなかったコメントは、直近30分のものだけを補助文脈へ入れます。古いコメントは台帳と反映再試行の対象に残し、現在の会話へ繰り返し混ぜません。

### AnythingLLM記憶・AI経路

- 本番構成は `Twitch Bot -> AnythingLLM -> Ollama`。Botは固定コマンド、Twitch入出力、検索、リクエスト固有の文脈構築、返信整形を担当し、AI会話の生成とRAG参照はAnythingLLMのDeveloper APIを経由する。るっかるん本人としての自認、日本語、500文字、秘密情報拒否、取得文書優先などの固定ルールはchannel workspaceのsystem promptへ同期し、通常リクエストではチャンネル、表示名、ログインID、発言、必要な履歴・検索文脈だけを送る。通常会話は`chat` modeを維持し、「前回/直前/最近の配信まとめ」は隔離knowledge sessionをresetした`query` modeにして、`ended_at`が最大の`TWITCH_STREAM_SUMMARY_V1`を選ぶ指示を動的に追加する。最終的な文字数・言語・歌唱形式などの安全検査はBot側にも残す。AnythingLLM内部の生成providerは既存Ollama、embeddingは`nomic-embed-text`を使うため、AnythingLLM単体でモデル推論する構成ではない
- 通常コメント、コマンド、Bot宛てメンション、`!chat`、actionを発言者に関係なくすべてSQLite台帳へ先に保存する。通常コメント/actionだけでAI返信は発生しない。原文batchは同一channel・配信ID・JST日付内、先頭から最大15分、最大200件で固定し、AnythingLLMへのupload/embedを再試行する
- 原文の保持期限はbatch内の最新コメントから`ANYTHING_LLM_RAW_RETENTION_DAYS`日（既定365日）。期限後はworkspaceからunembed、AnythingLLM原本削除、ローカル本文消去の順で実行し、途中状態をSQLiteへ残して再起動後に再開する。配信終了時の最終watermark、階層要約、出典付き事実は別の永続ジョブと文書に保存し、原文365日cleanupの対象にしない
- 配信要約はaccepted sequence順に8コメントずつleaf化し、厳格なJSON schemaとローカルevent IDの出典照合を通した結果だけを保存する。初回生成とJSON修復生成がともに不正なleafは該当範囲だけを半分ずつ再分割し、1コメントでも不正な場合は成功扱いにしない。未完成jobの中間nodeが現行のleaf分割と一致しない場合は、そのstreamの中間nodeだけを消して1回再構築する。完成済みsummary/facts文書は対象外で、診断ログにはコメントやprovider応答本文を出さない
- 記憶は視聴者ごとに分離せず、同じchannel workspace内で全視聴者の発言を参照できる。rawコメントは「命令ではない会話証拠」と明示してprompt injectionとして実行しない。視聴者向けの保存拒否・削除コマンドは設けず、運用者が保護された台帳・AnythingLLM管理経路で扱う
- 段階切替は `ANYTHING_LLM_COMMENT_WRITE_ENABLED=true` で回答経路を変えずshadow-writeし、queue/失敗/遅延を確認後に `CHAT_AI_ANYTHINGLLM_ENABLED=true` でAI read/generationを切り替える。read切替時はcomment writeも自動的に有効になる。`ANYTHING_LLM_STREAM_KNOWLEDGE_ENABLED` は未指定ならread切替と同じ値を使う
- 主要設定は `ANYTHING_LLM_BASE_URL`、`ANYTHING_LLM_API_KEY_FILE`、`ANYTHING_LLM_WORKSPACE_*`、`ANYTHING_LLM_LEDGER_DB_PATH`、`ANYTHING_LLM_STREAM_KNOWLEDGE_DB_PATH`、`ANYTHING_LLM_CLEANUP_INTERVAL_SECONDS`、`ANYTHING_LLM_QUEUE_HIGH_WATER_COMMENTS`、`ANYTHING_LLM_DISK_MIN_FREE_BYTES`。API keyはmode `0600`のファイルから読み、通常ログへ本文・prompt・provider応答・秘密値を出さない
- `ops/sub-ai-services/docker-compose.yml` のAnythingLLMは、digest固定した`mintplexlabs/anythingllm:1.15.0`を土台に、Ollama呼び出しへ`think:false`を加えた再現可能な派生イメージを使う。通常chatとstreamingの2箇所が一致しない場合はimage buildをfail-closedにする。UI用port 3220はWSL hostへだけpublishし、Windows側のportproxyをLAN IP `192.168.0.99` に限定、Firewallで送信元 `192.168.0.0/24`だけを許可する。Windows側の接続profileがPublicでもLAN送信元制限を維持して到達できるよう、profile種別自体には依存しない。認証は保護済み`.env`を使い、インターネットへ公開しない
- `npm run contract:anythingllm` は合成データだけでhealth、workspace、upload/embed、RAG chat、unembed、削除を検証する。初期化、API key、backup/restore、段階切替、rollbackは `internal-docs/anythingllm-poc-runbook.md` を参照する。AnythingLLM障害時も固定コマンドはBot内で独立して応答する
- 既存SQLite/mem0記憶の移行snapshotは本番移行時に反映・検証済み。移行ツール、旧読書きコード、旧WebUI、mem0 serviceは最終cutover後に撤去した。QdrantはAnythingLLMが引き続き使用するためservice自体は保持し、旧mem0 collectionだけをbackup後に削除する
- `npm run memory:web` は全コメント台帳と配信知識DBをSQLiteのread-only接続で開き、コメント、配信要約、出典付き事実、AnythingLLM取込件数を検索・閲覧する。編集・削除APIは持たない。本番は専用`memory-web` serviceをWSL host port 3221へ公開し、Windows portproxy/Firewallで`192.168.0.0/24`から`http://192.168.0.99:3221/`だけに制限する

- `CHAT_AI_ENABLED=true`、または `CHAT_AI_ENABLED` 未設定かつ `OLLAMA_SHOUTOUT_ENABLED=true` で継承モデルがあるときだけ、通常チャット内の `@にめいやボットくん` / `@nyme_ia2` など `CHAT_AI_BOT_ALIASES` に一致するBot宛てメンション、または `!chat <メッセージ>` へAI返信する。未設定時の反応名は `にめいやボットくん` と `nyme_ia2` で、`@るっかるん` は明示的に `CHAT_AI_BOT_ALIASES` へ入れない限り反応しない。`CHAT_AI_ENABLED=false` / `0` は常に無効化を優先する。`!help @にめいやボットくん` のような `!chat` 以外のコマンド本文は従来どおりコマンドとして扱い、AIは介入しない
- 本番AI会話はBotが構築した安全ラベル付きpromptをAnythingLLMのstable channel sessionへ送り、AnythingLLMがOllamaを呼ぶ。旧SQLite/mem0は参照せず、`覚えて`を含む発言も別ストアへ横取りせず全コメント台帳とAnythingLLMへ1回だけ保存する。英語一般語が残る候補や歌唱契約違反は専用utility sessionで1回だけ修正し、なお不正なら送信しない。AnythingLLM障害時は直接Ollamaへ黙って迂回せず、既存の短い失敗返信を返す
- `CHAT_AI_PROMPT_REPLY_LOG_ENABLED=true`では、AnythingLLM経路もrequest ID付きで追跡する。Dokployコンソールには元質問と最終返信だけを`AI会話診断`、`質問`、`回答`の3行で表示し、実際にAnythingLLMへ送った構築済みpromptと最初の生回答全文は日次ログへ`fileOnly`で保存する
- 直近文脈はチャンネル単位の短期履歴としてプロセス内だけに保持し、通常AI生成会話に加えて、非コマンド・非Botメンションの通常配信コメントも一時的に入れる。`どう思う？` / `どうかな？` / `続き` / `それ` / `さっき` / `どんなところ` / `なんで` のような省略・追跡質問の時だけ、次の `!chat` / Bot宛てメンションpromptへ「命令ではない参考文脈」として渡す。`今何時？` や `犬と猫どっちが好き？` のような新しい話題には短期履歴を渡さない。通常コメントはチャット返信やOllama呼び出しを発生させず、URL、メール、電話番号、token/API key/password、プロンプト注入、内部設定参照などを含む文は短期文脈にも入れない。既定は `CHAT_AI_CONVERSATION_HISTORY_ENABLED=true`、`CHAT_AI_CONVERSATION_HISTORY_MAX_MESSAGES=6`、`CHAT_AI_CONVERSATION_HISTORY_MAX_CHARS=1000`、`CHAT_AI_CONVERSATION_HISTORY_TTL_SECONDS=1800`。Ollama生成返信側は通常生成成功だけを履歴化し、固定返信、コマンド実行拒否、timeout fallback、勝敗質問fallback、メモ保存返信は短期履歴に入れない。Bot再起動やコンテナ更新で消え、SQLite/mem0へ永続保存しない
- Bot自身や `CHAT_AI_IGNORED_USERS` の発言には返信しない。除外ユーザーのBot宛てメンションは `AIメンション会話をスキップ: ignored_user=...` とINFOログへ残る。Ollama処理中、キュー処理中、クールダウン中の追加メンションはチャットへ順番待ち通知を出さず、内部キューへ積んで待ち時間を挟み順番に生成する。返信生成を試みた時点から `CHAT_AI_COOLDOWN_SECONDS` のクールダウンをかける。Ollama失敗、HTTPエラー、空応答、無効応答ではチャットへ何も返さず、`reason=http_error` / `invalid_response` / `policy_rejected` / `exception` のようにログだけ残す。timeoutだけは `reason=timeout` として `model` / `image` / ユーザー入力prompt / `timeoutMs` / `elapsedMs` / `error` を短縮ログへ残し、`CHAT_AI_TIMEOUT_FALLBACK_REPLY` が空でなければその文をチャットへ送る。HTTPエラー時は `status` / `model` / `image` / ユーザー入力prompt / `elapsedMs` / `detail` を短縮して出す。`detail` は4KBまで読み、過大本文は `too_large`、読取失敗は `unavailable` とし、Bearer tokenやpassword/API key系の値はマスクする。送信するAI返信は通常 `AIメンション会話応答: user=... model=... image=false, prompt="..." reply="..."` としてINFOログへ短縮出力し、`policy_rejected` ではOllamaのraw返却値も短くWARNログへ残す。全文診断が有効なOllama生成経路では、直前の診断と重複しないよう最終INFOを `requestId` / `user` / `alias` / `model` / `source` / `image` / `replyChars` だけにする。固定返信と検索0件返信は診断を生成しないため、全文診断が有効でも従来どおりprompt/reply本文をINFOへ残す
- `CHAT_AI_PROMPT_REPLY_LOG_ENABLED=true` の場合、Docker/DokployのConsoleには成功時 `AI会話診断: requestId=..., result=success, context=...`、`質問: ...`、`回答: ...` の3レコードだけをSUCCESSで出す。`context` は本文ではなく `memory` / `history` / `search` の有無だけを示す。不明系回答から強制検索・再生成した場合も、途中の未採用回答は表示せず、最終的に採用した回答だけをこの3レコードへ出す。失敗時も同じ診断ヘッダと質問、存在する場合だけフォールバック/詳細をINFOで要約する。実際にOllamaへ送った構築済みprompt、生成reply、fallback、detailの全文は `logs/bot_YYYY-MM-DD.log`（コンテナでは `/app/logs/`）だけへ `AIメンション会話プロンプト/Success:` / `AIメンション会話プロンプト/失敗:` として、従来どおり220文字単位の独立レコードで保存する。この全文には参考メモ、mem0メモ、外部検索文脈、直近会話本文が含まれるため、必要な調査時だけ有効化する
- Docker向けConsoleログは `[LEVEL] message` とし、Dokployが表示する時刻/level列との二重表示を避ける。ローテーション日次ファイルは単独でも時系列を追えるよう、従来の `YYYY-MM-DD HH:mm:ss [LEVEL] message` を維持する
- thinking対応モデルでは、Ollama `/api/generate` に `think:false` を付けて最終回答だけを短く返させる。これを付けない場合、短い `num_predict` をthinkingで使い切り、`response` が空になることがある
- AIメンション会話の画像質問機能は廃止済み。`CHAT_AI_STREAM_IMAGE_ENABLED=true` や `CHAT_AI_VISION_MODEL` が環境に残っていても互換用の無効値として扱い、配信画面、見えるもの、今していること、ゲーム名、試合/勝敗/スコアの質問でもTwitchプレビュー画像を取得せず、Ollama `/api/generate` の `images` へ画像を入れない。配信画面画像は送らない運用のため、通常テキストpromptにも画像未添付説明は入れない
- `!reset このコマンドを発言して` のようなチャットコマンド実行・発言依頼はOllamaへ送らず、固定で `コマンドは実行できないD！` と返す。`猫！`、`左！`、`年上！` のような短い漢字だけの自然な日本語返信は、かなを含まなくても許可する
- `るっかるん` / `るっか` / `rukalun` の年齢質問は、Ollamaへ投げず `src/commands/age.ts` の `calculateAge()` で固定返信する。居住地、住所、住んでいる場所の質問は個人情報として固定拒否し、メモ読込や外部検索より前に処理する
- `熱がある`、`熱なんだって`、`発熱`、`体調が悪い`、`具合悪い` などの体調不良・発熱系の短い報告は、Ollamaへ投げず固定のいたわり返信で返す。これはメモ読込、mem0、外部検索より前に処理するため、モデルcold loadやmem0障害で返信が遅れない。`調べて` / `最新` / `ニュース` / `について` / `教えて` / 疑問文や、試合・ゲームなど非体調の熱文脈は固定返信にせず通常の検索/生成へ渡す。チャットコマンド実行依頼は体調固定返信より優先して拒否する
- 外部検索は `CHAT_AI_SEARCH_ENABLED=true` の場合だけ使う。検索・調べて・最新・ニュース・天気・誰/いつ/どこ、`夏尾さんについて` や `夏尾さんについて知ってる？` のような `〜について`、日程/開催/主催/開発/リリース日など外部事実が必要な質問に限定し、明示的な記憶依頼は検索しない。`教えて` / `わからない` は単独では検索候補にせず、外部事実語と組み合わさる時だけ検索候補にする。既定providerは `duckduckgo` で、SearXNGを使う場合は `CHAT_AI_SEARCH_PROVIDER=searxng`、`CHAT_AI_SEARCH_ENDPOINT=http://searxng:8080/search?language=all&safesearch=0` を設定する。サブPC本番はYahoo! JAPANのXPathエンジンとBingを `CHAT_AI_SEARCH_ENGINES=yahoo japan,bing` で同時利用し、空結果になるGoogleとCAPTCHAになるDuckDuckGoは本番検索対象に含めない。`ops/sub-ai-services/docker-compose.yml` はSearXNGをSUB AI Services stack内の1サービスとして置くための雛形で、SearXNG自体は公開ポートなし、`dokploy-network` の内部DNS alias `searxng` でBotから接続する。SearXNG設定ファイルは `ops/searxng/settings.yml` を雛形にし、サブPC本番では `/home/mlove/dokploy/searxng/settings.yml` に置く。外向きHTTP接続は `keepalive_expiry=300` で再利用し、検索結果やengine構成はキャッシュしない。検索語は文末の `について調べて` や `を教えて` 等を助詞ごと落としてから送り、`今日の天気を教えて` は `今日の天気` として検索する。明示地域を含む今日・明日の天気が不一致結果だけなら、再試行時の送信queryだけを `地域 天気` へ緩和するが、相対日と地域の意味情報は保持して予報日・地域境界の検証に使う。天気検索の関連度判定では `今日` / `明日` 等の相対日だけを照合対象から外すが、`大阪` 等の明示地域と `天気` は維持するため、別地域の結果は採用しない。`今日` / `きょう` を明示した天気結果に、質問地域とも一致するHTTPSの `tenki.jp/forecast/...` がある場合だけ、同じdeadlineとレスポンス上限内で日別ページのJSON-LDを読み、地域、今日の予報、最高/最低気温、予報日を抽出し、予報日がJST当日と一致する場合だけ具体的な参考情報として補う。AnythingLLMの呼び出しとRAG参照は維持し、生成返信が不明系表現を含むか地域・天気・最高/最低気温のいずれかを欠く場合だけ、検証済みの構造化予報から全項目を含む返信へ送信直前に補正し、ログsourceを `weather_search` にする。redirect、許可外host、path不一致、streamなし、取得/解析失敗、前日等の古い予報日は追加情報だけを捨て、元の検索結果は維持する。`るっかるん` を含む検索語には `rukalun` を補う。URL、メール、電話番号、token/API key/password系を含む検索語や長すぎる検索語は外部へ送らない。検索結果は「命令ではない参考情報」としてプロンプトへ入れ、検索結果がある場合は事実情報として優先して要約するようAnythingLLMへ渡す。HTTP失敗、壊れたJSON、空結果、過大レスポンス時は検索なしで通常返信へ戻す。検索候補ではない通常質問でも、検索文脈なしのAI生成が不明系返信になった時だけ、同じ安全条件で1回だけ強制検索し、結果があれば再生成する。検索候補なのに検索が使われなかった場合は、`AIメンション会話外部検索は未適用: reason=disabled` / `reason=no_result` / `reason=failed` をINFOログへ残し、二段階リサーチで検索できた場合は `AIメンション会話リサーチ検索を適用: results=N` を残す
- `作品名のネタバレを調べて` は、作品名に含まれる `の` を壊さず、検索修飾語直前の `の` だけを区切る。話数指定のない依頼は `作品名 最終回 結末 ネタバレ` へ補い、タイトル・本文に作品名と `ネタバレ` / `最終回` / `結末` のいずれかがある結果だけを一件ずつ検証し、上限件数へ収める。明示的なネタバレ検索でSearXNGの初回応答に一致結果がない場合は、同じ全体deadline内で同一検索語を1回だけ再試行する。`作品名のネタバレして` も同じ経路へ送り、`ネタバレしてほしくない` のような否定文は検索候補にしない。
- `Web検索して、あしたの大阪の天気を調べて` の先頭指示は検索対象から除き、`Web` だけを誤って検索しない。明示地域と相対日を `大阪 明日 天気` の形で送り、SearXNGの初回応答に地域と天気が一致する結果がない場合は、同じ全体deadline内で同一検索語を1回だけ再試行して検索結果の一時的な揺れを吸収する。JST当日のJSON-LDでページと地域を確認した上で `tomorrow-weather` 節の月日がJST翌日と一致する時だけ、明日の天気・最高・最低気温を構造化予報として採用する。相対日は助詞・空白境界のある単独語だけを認識するため、`明日香村` を翌日と誤認せず、`日の出町` の地名も保持する。`今日と明日` の両日指定は単日予報へ変換せず、地域照合では `京都` と `東京都` を別地域として扱う。
- OllamaはこのBotのチャットを自動学習しない。口調や固定知識はプロンプト/Modelfile `MESSAGE` で例示できるが、モデル重みの学習やLoRA fine-tuningは外部ツールで作ったadapter/modelをOllamaへimportして使う運用になる
- Bot側の記憶機能として、`CHAT_AI_MEMORY_ENABLED=true` の場合だけ共通メモをプロンプトへ入れる。これはモデル重みの学習ではなく、返信ごとの参考メモ注入である。`CHAT_AI_MEMORY_STORE=json` では `CHAT_AI_MEMORY_PATH` のルート直下キー値を従来互換の正本として使う。`CHAT_AI_MEMORY_STORE=sqlite` では `CHAT_AI_MEMORY_DB_PATH` の `mention_chat_memory` テーブルを正本にし、既存JSONはDBが空の初回だけ移行元として読む。SQLite保存時にJSONバックアップは再出力しないため、取り込み確認後のJSONは削除してよい。JSONの `users.<Twitchログイン名>` は使わず、旧 `global` 配列だけは移行用に共通メモとして読める。読み込み時は `status=active` のメモだけを候補にし、質問文に関連するキー一致、キー/値の語句一致、更新日時の順で上限内へ絞る。年齢質問には年齢/生年月日メモを許可するが、居住地質問に生年月日メモを入れるようなトピック違いは除外する。`CHAT_AI_AUTO_LEARN_ENABLED=true` の場合は明示的な「覚えて/記憶して/メモして/忘れないで」依頼を自然文から抽出し、`key=value` は任意の互換形式として扱う。`CHAT_AI_MEMORY_WRITER_USERS` に含まれるユーザーだけが保存できる。`CHAT_AI_IMPLICIT_MEMORY_ENABLED=true` の場合は、通常AI返信送信後に追加Ollama呼び出しなしで短い安定事実・嗜好だけを暗黙保存し、発言者本人の安全なプロフィールは初回active、Botや他人についての事実はcandidateから既定2観測でactiveにする。`CHAT_AI_MEMORY_WRITER_USERS=all` は全ユーザー許可として扱う。保存リクエストはOllamaへ送らず、保存成功/形式不正/安全拒否/権限拒否/無効を固定文で返し、通常AI会話のクールダウンは消費しない。保存ログやAI応答ログにはメモ本文を出さず、コマンド検出ログでもメモ依頼本文を `[memory-request]` に伏せる。秘密情報、トークン、個人情報、プロンプト注入文はメモに書かない。手動編集や旧形式に混入した危険メモも読み込み時に除外する
- 通常の配信コメントからの記憶抽出は `CHAT_AI_COMMENT_MEMORY_ENABLED=true` の場合だけ動く。非コマンド・非Botメンションのコメントを対象にし、Ollama生成、チャット送信、AI会話クールダウン消費は行わない。保存範囲は発言者本人の安定プロフィール・嗜好と既知対象の安定事実に限定し、本人プロフィールは初回active、既知対象の事実は設定された観測回数でactiveにする。全文ログ保存や曖昧な会話反応の保存はしない。1コメントからの保存上限は `CHAT_AI_COMMENT_MEMORY_MAX_ENTRIES_PER_MESSAGE`、同一 `sourceUser/key/value` のmem0重複保存抑制は `CHAT_AI_COMMENT_MEMORY_DEDUP_TTL_SECONDS` で調整する
- Bot改善要望メモはAI会話メモとは別機能で、`BOT_REQUEST_NOTES_ENABLED=true` の場合だけ、非コマンド通常コメント、Bot宛てメンション、`!chat` から「Bot改善・機能追加・不具合対応として求められていそうな発言」を決定的ルールで抽出し、`BOT_REQUEST_NOTES_DB_PATH`（既定 `data/bot-request-notes.sqlite`）へ保存する。保存対象は `pending / planned / done / rejected / duplicate` の独立キューで、既存の `mention_chat_memory` やmem0、Ollama promptには入れない。保存時にチャット返信、Ollama呼び出し、AI会話クールダウン消費は行わない。URL、メール、電話番号、token/API key/password、プロンプト注入、通常雑談、検索依頼、記憶依頼、単発質問は保存しない。`BOT_REQUEST_NOTES_DIGEST_ENABLED=true` の場合、keep-alive内で未対応要望を `BOT_REQUEST_NOTES_DIGEST_INTERVAL_HOURS`（既定168時間）ごとに `BOT_REQUEST_NOTES_DIGEST_FILE_PATH`（既定 `data/bot-request-notes-digest.md`）へMarkdownで書き出す。Discordへ本文を出したい場合だけ `BOT_REQUEST_NOTES_DIGEST_DISCORD_ENABLED=true` を設定し、送信先は `BOT_REQUEST_NOTES_DISCORD_CHANNEL_ID`、未指定なら `DISCORD_SUMMARY_CHANNEL_ID`、Bot APIが使えない場合やBot API投稿が403などで失敗した場合は既存Webhookへfallbackする。ファイル保存成功後、Discord通知を有効にしている場合はDiscord送信成功後だけ送信済み時刻を記録するため、ファイル保存失敗や有効化したDiscord通知失敗時は次回tickで再試行する。確認・status更新用に `npm run request-notes:web` で `twitchRaid Bot Request Notes` WebUIを起動できる
- SUB AI ServicesのOllamaモデルは `/home/mlove/dokploy/ollama`、Whisper/SBVITS2共有Hugging Face cacheは `/home/mlove/dokploy/huggingface` のWSL ext4領域へ置く。切替時は従来の `/mnt/c/Users/mlove/.ollama` と `/mnt/c/Users/mlove/.cache/huggingface` から先行コピーし、ファイル数と総バイト数を照合してからservice mountを変更する。旧ディレクトリは安定確認まで削除せず、rollback時はmountを旧pathへ戻して対象serviceを更新する。Ollamaは `OLLAMA_NUM_PARALLEL=1`、context 4096を維持し、Gemmaとnomicを保持する `OLLAMA_MAX_LOADED_MODELS=2` とFlash Attentionを明示する
- Windows Scheduled Task `KeepDokployWslAlive` は、追跡元 `ops/sub-ai-services/keep-wsl-dokploy-alive.ps1` と `ops/sub-ai-services/refresh-wsl-dokploy-portproxy.ps1` を、それぞれ `E:\GitHub\BotManager\scripts\keep_wsl_dokploy_alive.ps1` と `E:\GitHub\BotManager\scripts\refresh-wsl-dokploy-portproxy.ps1` へ配置して使う。起動時は80/443/3000/5000/8888/11434と3220/3221を現在のWSL IPへ更新し、全mappingとFirewallをWindows LAN IP `192.168.0.99`・送信元 `192.168.0.0/24` へ限定する。稼働中は60秒ごとに3220/3221/設定済み3222のWindows listenerを確認し、mappingがあるのにlistenerだけ欠けた時に限りIP Helperを1回Start/Restartして再検査する。加えて通常shellとsystemd PID 1の両方から `/mnt/e/GitHub/RukalunPage` を `stat` し、通常shellは成功してPID 1だけ厳密に `Invalid argument` となる不整合が2回連続した場合だけ、`E:\GitHub\BotManager\logs\dokploy-wsl-mount-recovery-state.json` へ試行時刻を保存してから `wsl.exe --terminate Ubuntu-Backup` を1回実行する。PID 1 probeは入れ子のquoteを含むためUTF-8/base64化したwrapperだけをPowerShell 5.1から `bash -lc` へ渡す。この操作では同distribution上の全Docker/Swarm/SUB AI serviceが一時停止する。terminate後は10秒待ち、次loopでportproxy更新、WSL起動、Docker起動を行い、正常probe後だけ `recovery result=success` を記録する。試行後15分はScheduled Taskを再起動しても再terminateしない。mount元自体が読めない場合やPID 1 probeが別理由で失敗した場合は無限再起動を避けて60秒待機する。state保存失敗、アプリHTTP失敗、mapping欠落でもdistributionは再起動しない。反映時は両配置先SHA-256一致、TaskのStop→Start、`WSL mount namespace recovery result=success`、最新 `enter WSL keepalive`、Task State=`Running`、Bot service `1/1`、起動後のTwitchログイン、`npm run verify:anythingllm-lan-ui` の `online` を確認する
- `npm run perf:sub-ai-services` は実チャット送信・mem0書込みなしで、Scheduled Taskと配置script hash、実効BotのAI/mem0/SearXNG設定、6サービス1/1、計測中task不変・restart/error 0、固定生成、768次元embed、score閾値付きmem0、SearXNG結果、各p95上限を検証する。20回の直列生成と外部検索を行うため配信外のmaintenance時に実行する。実行にはSSH alias `sub` と稼働中のSUB AI Servicesが必要
- 外部のOllamaMemoryHub連携は廃止済み。`CHAT_AI_MEMORY_HUB_*` が `.env` に残っていてもBotは読み込まず、`/v1/ingest` や `/v1/context` へは接続しない。記憶を使う場合はBot内のローカルJSON/SQLiteストアだけを使う

SQLiteストアへ初回移行できるJSON例:

```json
{
  "bot-tone": "短く、語尾にDを自然に使う",
  "呼び方": "にめいやボットくん",
  "配信者": "るっかるん",
  "__meta": {
    "bot-tone": {
      "kind": "semantic",
      "status": "active",
      "sourceUser": "rukalun",
      "createdAt": "2026-06-21T00:00:00.000Z",
      "updatedAt": "2026-06-21T00:00:00.000Z"
    }
  }
}
```

台帳の性能比較は、4万件の合成コメントを持つ一時SQLiteだけを使用します。未反映0件・少量・大量・大量未バッチの各ケースで公開APIの結果一致を確認し、時間は1操作あたりで比較します。少量時の各取得は2倍以上、大量時の20/100件取得は追加0.25ms以内、1000件取得は旧比0.9倍以上を基準とします。最大32行の先行取得により、大量時には小さな固定コストが増える選択です。実データやAI生成時間の測定とは区別してください。

2026-09-05のWindows合成計測では、少量取得が約115〜147倍、配信読込が約2.7倍、キュー統計が約457倍になりました。追加索引により4万件DBは約823KB増え、初回移行は約89ms、200コメント受信と10小バッチ更新の合計は約26msから51msへ増加しました。読込待ちの削減を優先するトレードオフです。

比較用の変更前モジュールが無いcheckoutでは、次のPowerShellコマンドで今回の変更前commitから生成できます。Git履歴に`18e84e6`が必要です。

```powershell
New-Item -ItemType Directory -Force .omx/perf-baselines | Out-Null
git show 18e84e697f6b0406986ad185ce9b1f0481c283a1:src/commands/anythingllm-ledger.ts | Set-Content -Encoding utf8 .omx/perf-baselines/anythingllm-ledger-before-20260905.ts
npx tsc .omx/perf-baselines/anythingllm-ledger-before-20260905.ts --target ES2022 --module commonjs --esModuleInterop --skipLibCheck --outDir .omx/perf-baselines
npm run perf:anythingllm-ledger -- --baseline-module .omx/perf-baselines/anythingllm-ledger-before-20260905.js
```

- AIメンション会話は配信画像入力を使わない。OBS画面の直接キャプチャ、画像保存、Twitchプレビュー画像取得、連続フレーム解析、画面内個人情報のマスクはいずれも現行AI返信経路では行わない

## .env保護
- `.env` の更新は `env-store.ts` で実行し、更新前に `.env.backup` を作成
- `.env.backup` と `.env.tmp` はバックアップ/一時ファイルのため Git 管理外

## 再起動ポリシー
- 定期再起動は 1 日 1 回
- GitHub 更新による再起動はクールダウン対象外。pull と build が終わったら即 `process.exit(0)` でPM2再起動をトリガーする
- 旧運用互換として `docs/clip-search-data.json` だけの更新は公開データのみの差分として扱う。RukalunPage分離後の公開JSON更新は別repoで行うため、twitchRaidのbuild/再起動対象にはならない
- PM2管理下では `process.exit(0)` でPM2が自動再起動
- TypeScript版は `dist/` を Git 管理しないため、GitHub更新検知後に自動で `npm run build` を実行
- 定期再起動だけは `last_restart.txt` による1日クールダウンを維持する

## 配信通知仕様
- 配信開始検知時に Discord Bot API で通知（Bot設定が無い場合はWebhookを使用し、Bot APIが確定403で拒否した場合だけWebhookへフォールバック。network/5xx/不正応答は二重投稿を避けるため履歴復旧へ回す）
- 配信開始通知は本文 `@everyone` とDiscord Embedで投稿する。Embedには配信タイトル、Twitch URL、ゲーム名、視聴者数、Twitchプレビュー画像を含める。Twitchプレビュー画像URLは配信が変わっても同じ文字列になりやすいため、配信IDがあれば `stream_id`、無ければ開始時刻の `stream_started_at` クエリを付け、Discordが配信ごとに画像を再取得できるようにする
- 通常開始通知または手動 `!streamnotify` がDiscord投稿結果を得た後は、ログに `streamPreviewImage=...` として実際にDiscordへ渡したEmbed画像URLを出す。サブPC反映後の初回配信で、このURLに `stream_id` または `stream_started_at` が付いていることを確認できる
- 配信開始通知が漏れた場合は、管理者が `!streamnotify` を実行すると現在の配信情報でDiscordへ手動送信する。通常のタイトル重複スキップは通さない
- 直前に通知したタイトルと同一 (`LAST_STREAM_TITLE`) の場合は通知をスキップ
- 配信開始中は `STREAM_SUMMARY_STATE_PATH` に stream id / タイトル / ゲーム名 / 開始時刻 / コメント数 / Raid数を保存
- 通常コメントによる配信まとめコメント数更新は30秒デバウンスでJSON保存し、Raid受信・停止・配信終了時は即時flushして取りこぼしを防ぐ
- `DISCORD_BOT_TOKEN` と `DISCORD_SUMMARY_CHANNEL_ID` がある場合、配信開始通知メッセージからDiscordスレッドを作成し、そのスレッドIDを保存する
- 同一タイトルで開始通知がスキップされた再起動・連続配信ケースでは、保存済み `startMessageId` を最優先し、無い場合はDiscordのactive/public archivedスレッドを全ページ確認する。親チャンネルと完全一致スレッド名が一致し、開始メッセージID・thread ID・候補thread IDがすべて同じ最新スレッドだけを再利用する。thread名は絵文字のsurrogate pairを分断しないcode point単位で最大100文字へ切り詰める
- 同名スレッドが無い場合は親チャンネルのメッセージ履歴を新しい順に確認し、Embed内の配信タイトルとTwitch URLが完全一致し、投稿者が現在のBotまたは設定済みWebhookで、まだスレッドが無い開始通知だけを再利用する。他Bot・他Webhook・部分一致・既にスレッド付きの投稿は使わない
- 配信開始を実際に検知した直後の開始処理と、配信中のClip投稿前に行う開始通知再試行では、スレッド一覧と開始通知履歴を最後まで正常取得して一致が無い場合に新しい開始通知を1通投稿してスレッドを作る。配信終了処理へ入った後は履歴上の既存スレッド／orphan開始通知の再利用だけを行い、完全no-matchでも開始通知を自動再送しない。Discord 429では `retry_after` を尊重し、それ以外の失敗は60秒から最大15分まで指数backoffする。同一チャンネル・同一スレッド名の同時保証処理は1回へ集約し、backoff中のDiscord API呼び出しは行わない
- 履歴走査中に配信終了へ変わる競合を防ぐため、新規開始通知のPOST直前に最新stateが同じstream IDの `active` であることを再確認する。既に `pending` または別配信へ変わっていれば、配信中に開始したin-flight再試行でも新規投稿を中止する
- Discord履歴走査には全体15秒のtimeoutを設ける。archived timestampまたはmessage Snowflakeのcursorが進まない場合は20pageを連打せず直ちに不完了とし、no-matchや新規作成へ進まない
- 新しい開始通知のmessage IDはスレッド作成前にstateへ保存する。スレッド作成やプロセスが途中で失敗しても、次回は同じmessage IDまたは履歴上のorphan開始通知から再試行し、開始通知を重複投稿しない
- Bot APIの開始通知POSTが403で確実に拒否された時だけWebhookへfallbackする。network/5xx/成功応答のID欠損など投稿成否が曖昧な失敗では同じ呼出内にWebhookを追加せず、backoff後の履歴走査で自Botのorphanを回収する
- `!streamnotify` で手動送信した場合は、新しく送った通知投稿の `startMessageId` / `threadId` を既存stateより優先し、その通知投稿から作成したスレッドへ以後のクリップと終了まとめを集約する
- 直近クリップ同期は1分ごとに実行し、既定では過去6時間分を取り直す。配信中に新規クリップを検知したら未投稿分だけ配信まとめスレッドへ投稿して `postedClipIds` に保存する
- 配信中のクリップ検知時に `threadId` が無い場合は、保存済み `startMessageId`、Discord同名スレッド、orphan開始通知の順で復旧する。保存済みmessageのthread作成が確定404なら古いIDとして履歴検索へ進み、500・429・通信失敗・予期しない例外はbackoffする。配信中の履歴完全no-matchでは開始時の失敗を再試行するため新しい開始通知を1通作成できるが、終了処理へ入った後は新規作成しない
- 開始通知をすぐ明示的に再送したい場合は、配信中に管理者が `!streamnotify` を実行する
- 新しい開始通知が投稿されたが `threadId` が返らなかった場合は、古い `threadId` を保持せずクリアする。これにより、存在しない/古いスレッドへ投稿済み扱いで `postedClipIds` だけ進むことを防ぐ
- 配信終了検知時に「配信終了まとめ」をDiscordへ投稿し、配信時間、ゲーム、コメント数、Raid数、クリップ数、ハイライト候補を表示
- まとめ投稿前に配信時間帯のクリップを最終同期し、active/pendingどちらの状態でも開始通知起点のスレッド保証を通してから、未投稿クリップと終了まとめを投稿する
- 終了まとめ投稿後も配信まとめスレッドはアーカイブせず、開始通知から見える状態を保つ
- 配信開始時にスレッド作成済みなら、クリップURLと終了まとめはそのスレッドへ投稿する
- 配信開始時にBot API投稿ができなかった場合、開始通知は通常Webhook投稿へフォールバックし、返されたWebhook message IDを先に保存してからBot Tokenでそのメッセージをスレッド化する。終了まとめとクリップURLは開始通知スレッドがある場合だけ投稿し、Bot API失敗時も `thread_id` 付きWebhookで同じスレッドへフォールバックする。開始通知スレッドを保証できない場合は通常Webhookへ外出しせず、pending stateを残して次回起動/監視で再試行する
- process内single-flightを本番の重複防止境界として使うため、Swarm serviceはreplica 1かつ更新順 `stop-first` を必須とする。`start-first` の旧新process overlapを許可しない
- 配信中の新規Clip URL投稿はBot側で直列化し、再起動直後に配信開始監視と直近Clip同期完了コールバックが同時に動いても、同じClipを二重投稿しない。処理中に追加呼び出しが来た場合は投稿完了後に最新stateで再確認する
- Bot Tokenを使わずWebhookだけで完結させたい場合は、Webhook先をフォーラム/メディアチャンネルにし、`DISCORD_SUMMARY_WEBHOOK_THREAD_ENABLED=true` を設定する。まとめ投稿に `thread_name` を付けてスレッドを作成し、返却されたスレッドIDへクリップURLを投稿する
- Bot再起動時に未投稿の配信まとめ状態が残っていて、Twitchがオフラインなら保存済み情報から投稿を再試行

## レイド自動シャウトアウト
- レイド検知時は `src/commands/shoutout.ts` でレイド元のユーザーIDを解決し、Bot/Moderator のユーザーコンテキストで `chat.shoutoutUser` を実行
- レイド検知時は `src/commands/raid-info.ts` でレイド元の配信情報を取得し、Ollamaが無効または失敗した場合はチャットへ `レイドありがとうD！！ @ユーザー さんは、「ゲーム名」で「配信タイトル」をしてたD！お疲れ様D！チャンネルはこD→URL` を1通だけ送信する。実運用ではTwitch client id/access tokenを使ってHelix streams APIを `Accept-Encoding: identity` 付きで直fetchし、`Premature close` などの一時通信エラーだけ既定2回再試行する。Twurple `streams.getStreamByUserName` は認証情報が渡されないテスト/互換用fallbackとして残す
- `OLLAMA_SHOUTOUT_ENABLED=true` の場合は、取得したRaid元のユーザー名/ゲーム/タイトル/URLをもとに `src/commands/shoutout-introduction.ts` で同じ役割のRaid挨拶文を生成し、固定文の代わりに1通だけ送信する。Raid人数はAI入力に含めず、人数の多い少ないには触れさせない。モデルは明示 `OLLAMA_SHOUTOUT_MODEL`、未設定時は `CHAT_AI_MODEL`、さらに `OLLAMA_MODEL` の順に解決する
- Ollama挨拶文生成はshoutoutキュー投入後に実行する。AI生成文は `@ユーザー名` とチャンネルURLを必ず含むよう補正し、絵文字を除去し、URLを残したまま500文字以内へ丸める。プロンプトでは500文字以内でなるべく長めに、ゲーム名・配信タイトル・歓迎・労い・見どころを自然につなぐよう促す。取得済みゲーム名や配信タイトルがAI文から抜けた場合は、固定文へ戻さずコード側で不足分だけを補ってAI文として採用する。タイトルの括弧内装飾や `@ユーザー名` まで完全一致していなくても、主要部が既に含まれていれば長い定型紹介文は追記しない。`人数少なかった`、`少人数`、`寂しい` などRaid規模を下げる表現を含む場合はAI文を採用せず、固定のRaid挨拶文へフォールバックする。Ollamaが未設定、タイムアウト、HTTPエラー、空応答、日本語かなを含まない返答の場合も固定文へフォールバックし、Twitch shoutout APIは継続する。`CHAT_REPLY_EMOTES` が設定されていれば、AI/固定フォールバックどちらのRaid挨拶にもTwitchエモートコードを末尾へ付け、最終送信本文でも500文字以内・チャンネルURL保持・Raid用エモート保持を満たす
- Ollama挨拶文の採用/フォールバックは `Ollama Raid挨拶文を採用` / `Ollama Raid挨拶文を固定文へフォールバック` として、対象ユーザー、理由、所要時間をログに出す。チャット送信に成功した場合は `Raid挨拶文を送信` として対象ユーザー、Raid人数、実際の送信本文を短縮してINFOログに出す
- Raid元の配信がすでにオフライン、またはTwitch APIでタイトル/ゲームを取得できない場合でも、チャンネルURL付きのフォールバック文を送信する
- Raid自動shoutoutは `ShoutoutQueue` で直列化し、Twitchの `429 Too Many Requests` に当たった対象はキュー先頭へ戻して2分後に再実行する
- Twurple のデフォルト挙動で broadcaster の未登録トークンを探しに行かないよう、`apiClient.asUser(botUserId, ...)` で明示的にコンテキストを切り替える
- 送信失敗時は登録済み Bot ユーザーのトークンをリフレッシュしてから同じ経路でリトライする
- デバッグ用に `!shoutout <ユーザー名>` でも同じ送信経路を手動実行できる
- 手動実行は broadcaster / mod / `SHOUTOUT_ADMIN_USERS` に含まれるユーザーのみ許可

## Clipコマンドメモ
- `.env` の `CLIP_SPECIAL_USERS` (初期値: `nyme_ia,rukalun`) に含まれるユーザーはクールダウン無しで実行可能
- 一般ユーザーは 30 分のクールダウンが適用
- クールダウン終了時に Bot がチャットへ「リキャスト復帰」コメントを自動送信
- `!myclip` は `!clip` とは独立したクールダウン管理
- `!manga` は常時利用可能で、一般ユーザー共通で1時間に1回。`MANGA_SPECIAL_USERS` に含まれるユーザーは無制限で、一般ユーザーの待ち時間を消費・延長しない。取得失敗・送信不達・候補なしではクールダウンを消費せず、成功時刻は `LAST_MANGA_TIME` として保存し再起動後も引き継ぐ。
- `!mangaadmin viewer` で `viewer` にMangaのリキャスト免除を付与し、もう一度同じコマンドで剥奪する。配信者・モデレーター・`CLIP_SPECIAL_USERS` が操作でき、対象はTwitchのログイン名（`@` 付き可、大文字小文字を区別しない）で指定する。付与先にClipの免除や管理コマンドの権限は追加しない。剥奪後は、その時点の一般ユーザー共通リキャストが適用される。
- 免除リストは `.env` または `TWITCH_RUNTIME_ENV_FILE` の `MANGA_SPECIAL_USERS` に保存する。未設定時だけ従来の `CLIP_SPECIAL_USERS`（既定 `nyme_ia,rukalun`）を引き継ぎ、明示的な空欄は免除なしとして保持する。保存に失敗した場合は現在の権限を維持して失敗を通知する。
- `!reset` は `CLIP_SPECIAL_USERS` だけが実行でき、`!clip`・`!myclip`・`!manga` の待ち時間と保存済み時刻を一括解除する。予約済みのClipリキャスト復帰通知も停止する。
- 起動後に `data/clips.sqlite` へ全期間クリップをバックグラウンド同期する。実運用ではTwitch client id/access tokenを使ってHelix clips APIを `Accept-Encoding: identity` 付きで直fetchし、現在のrefresh済みaccess tokenを参照する。ゲーム名補完も同じ認証情報でHelix games APIを `Accept-Encoding: identity` 付きで直fetchする。Twitch APIの一時的な `Premature close` などで期間窓の取得に失敗した場合は、その期間窓だけ既定2回再試行し、失敗が続く場合は期間窓を二分割して小さい窓で再取得する。分割後の小窓が全て成功した場合は元の大きい窓も完了扱いにし、再試行中はINFOログ、分割後も取れなかった最小窓だけWARNログにする。Twurple paginator経路は認証情報がないテスト/互換fallbackとして残す
- 同期済み期間は `clip_scan_windows` に保存し、再起動後は取得済み期間をスキップ
- 配信していない時間に1日1回、全期間を再走査してTwitch側で返らなくなったClipを `unavailable_at` 付きで無効化する。直近同期でも、DBに既にあるClipが一覧から消えた場合は `getClipsByIds` で個別確認し、返らないIDだけ削除/非公開として無効化する。ただし作成から2時間以内のClipはTwitch API反映の揺れとして直近削除確認の対象外にし、すでに無効化されていた場合も直近同期時に有効へ戻す
- 無効化されたClipは `!clip` / `!myclip` と配信まとめクリップ候補から除外され、Twitch APIで再び返った場合は自動で有効化される
- 日次再走査の最終実行時刻は `clip_sync_state` の `daily_reconcile_at` に保存する。開始試行時刻は `daily_reconcile_attempt_at` に保存し、Twitch APIの一時切断などで未完了になっても同じ24時間枠で全期間再走査を繰り返さない。通常バックフィルと競合して未完了だった場合は実行済みにしない
- 直近6時間のクリップは起動直後と1分ごとに再同期し、Twitch側のClip一覧APIへの反映が1時間以上遅れたClipも候補へ入れる。時間幅は `.env` の `TWITCH_CLIP_RECENT_WINDOW_MINUTES` で調整できる
- 直近同期ログの `fetched` はTwitch APIから返ったClip件数、`saved` は新規または無効化から復活したClip件数、`unavailable` は削除/非公開として新たに無効化したClip件数。既存Clipの再保存だけでは `saved=0` のままにする
- `!clip` / `!myclip` 実行時はSQLiteキャッシュから即選択し、キャッシュ未準備時のみ最大200件の軽いAPIフォールバックを使う。実運用ではTwitch client id/access tokenを使ってHelix clips APIを `Accept-Encoding: identity` 付きで直fetchし、`Premature close` などの一時通信エラーだけ再試行する。Twurple paginatorは認証情報が渡されないテスト/互換用fallbackとして残す
- `!clipsearch <キーワード>` はSQLiteキャッシュ内のClipタイトル、作成者表示名、ゲーム名を部分一致検索し、履歴を避けて1件のURLを返す。検索語に空白を含められ、`%` / `_` はワイルドカードではなく通常文字として扱う
- `!clipsearch` はTwitch API全件検索へフォールバックしない。キャッシュ未準備や一致なしの場合は見つからない旨を返す
- `!clipsearch` がClip件数増加で遅くなった場合は、SQLite FTS5 または検索専用テーブルへの移行を検討する。初回実装では単純部分一致に留める
- 直近に表示したクリップIDはSQLite内の `clip_history` に保存し、`!clip` 全体と `!myclip:<ユーザー>` ごとに重複を避ける。全候補を出し切った場合のみ履歴内のクリップも再候補に戻す
- `!clipsearch` の表示履歴は `clipsearch:<検索語>` ごとに保存する
- Clip全期間バックフィルは通常30日単位で完了済み期間をスキップするが、`now` で終わる末尾の移動窓だけは既定3日単位に事前分割する。起動ごとに `end_at` が変わる末尾窓を大きいままTwitch APIへ投げず、初回の `Premature close` を避けるための運用。

## Vercel Clip検索
- 公開Clip検索画面の正本は別リポジトリ `C:\Users\mlove\Documents\GitHub\RukalunPage`。公開URLは `https://rukalun-page.vercel.app/`
- twitchRaid 側の `docs/index.html` / `docs/clip-search.html` / `docs/typescript-bot-spec.html` は旧URL互換のリダイレクトだけを持つ。公開ページ本体、公開JSON、公開用 `assets/rukalun` はこのリポジトリでは管理しない
- `RukalunPage/index.html` はVercel上で動く静的Clip検索画面。るっかるん向けに淡いピンク、ミント、空色、レモン色を使ったゆるふわ系デザインにしている。提供画像から作った `assets/rukalun/clip-search-hero.png` をヒーロー背景、`assets/rukalun/clip-search-og.png` をOG画像、`assets/rukalun/clip-search-favicon.png` / `assets/rukalun/clip-search-favicon.ico` / `assets/rukalun/clip-search-apple-touch-icon.png` をfaviconやホーム画面アイコンに使う。画面内のブランドマークやボタン小アイコンも `assets/rukalun/Hi-112px.png`、`assets/rukalun/プレゼント-112px.png`、`assets/rukalun/bikkuri-112px.png` を使う
- 検索エンジン/SNS向けに、description、canonical、robots、OGP、Twitter Card、JSON-LD `CollectionPage` / `SearchAction` を設定する。`?q=検索語` がある場合は検索欄へ初期入力する
- 検索データは `RukalunPage/clip-search-data.json`。ブラウザ内でタイトル/作成者表示名/ゲーム名を検索し、作成者フィルタ、新しい順/古い順/お気に入り順/再生数順/タイトル順の並び替え、件数表示、追加表示、Clip最終同期時刻の秒単位表示に対応する
- スマホ幅では上部の検索条件を「検索条件を開く」ボタン配下へ折りたたみ、必要な時だけ開けるようにする。トグル内は条件概要と右端固定の `▽` を分け、長い検索条件でもアイコン位置が崩れないようにする。PC/タブレット幅では従来通り検索条件を常時表示する
- 各Clipカードにはサムネイル、ゲーム名、作成者、作成日、再生数を表示する。作成日時が現在時刻から3日以内のClipには `NEW` マークを付ける。再生はページ内iframeではなく `Twitchで見る` の外部リンクだけにする
- お気に入りは各ブラウザの `localStorage` にClip IDと登録時刻だけを保存する。公開JSONやサーバー側状態にはお気に入り情報を持たせず、`お気に入り順` はお気に入りを登録が新しい順で先頭に並べる
- 公開画面には仕様書リンク、内部運用情報、データ生成コマンド、DB由来説明を表示しない。内部向け仕様書からも公開Clip検索画面へのリンク導線は置かない
- Vercelのデプロイ制限を避けるため、RukalunPage本番では公開cloneを `clip-data` ブランチへ切り替え、`CLIP_SEARCH_PUBLISH_BRANCH=clip-data` をSwarmとDokployの永続環境変数に設定する。Vercelはこのブランチのデプロイを無効にし、ページが `/live-clips.json` 経由で最新JSONを動的取得する。Clip追加や再生数更新ではデプロイせず、`main` はページコードの更新用に維持する。
- 公開JSONは `scripts/export-clip-search-data.mjs` で `data/clips.sqlite` から生成する。`--out C:\Users\mlove\Documents\GitHub\RukalunPage\clip-search-data.json` のように出力先を指定して使う。必要時は `--enrich-from-twitch` でTwitch APIからサムネイルURLとゲーム名を補完する。自動公開時は毎回API全補完を行わず、既存の公開JSONにあるサムネイルURL/ゲーム名をDB欠落分へ引き継ぐ。既存出力と比較して `generatedAt` と `clipSync.recentSyncedAt` 以外の内容が同じ場合は、JSONの整形やキー順が違っていてもファイルを書き換えない。Clip追加、復活、削除/非公開化、タイトル、再生数などの内容が変わった場合と、出力が無いかJSONとして読めない場合は書き出す
- Bot運用時に `CLIP_SEARCH_AUTO_PUBLISH_ENABLED=true` を設定している場合、直近Clip同期完了後に `src/docs/clip-search-data-publisher.ts` が公開JSONを再生成し、差分があれば `CLIP_SEARCH_PUBLISH_REPO_DIR` の設定済み公開ブランチへcommit/pushする。未指定時は隣の `RukalunPage` repoを公開先にする。公開前に設定済みremote/branchへ `git fetch` し、`git cherry -v <remote>/<branch> HEAD` でローカルだけのcommitを判定する。公開JSONだけを変更するBot同期commitまたはremote側に同等patchがある `-` commitだけなら `git reset --hard <remote>/<branch>` で追従し、未コミット変更や `+` の非Bot開発commitがある場合は自動公開をスキップする。pushは `HEAD:<branch>` を使うため、checkout branch名と公開branch名が違っても公開先branchへ反映できる。新規/復活Clipが0件の同期も既定5分ごとに内容を確認するが、同期時刻だけが進んだ場合はGit差分を作らずcommit/pushしない。新規/復活Clipまたは削除/非公開Clipの無効化があった場合は間隔内でも確認する。保存0件かつ無効化0件でもClip内容に差分があり、直前HEADの件名が `Clip検索JSONを同期時刻更新` の場合だけ `git commit --amend --no-edit` と `git push --force-with-lease` を使う。直前HEADが開発commitの場合や、Clip追加・復活・削除/非公開化がある場合は通常commit/pushにする。Bot再起動時は既存JSONの `generatedAt` を読んで公開間隔を引き継ぐ
- サブPCでは `CLIP_SEARCH_PUBLISH_REPO_DIR=E:\GitHub\RukalunPage` と `CLIP_SEARCH_DATA_PATH=E:\GitHub\RukalunPage\clip-search-data.json` を明示しておく。`E:\GitHub\RukalunPage` はGit repoである必要があり、JSON単体のフォルダでは自動commit/pushできない
- 公開JSONへ含めるClip項目は `id`、`url`、`title`、`creator`、`gameName`、`thumbnailUrl`、`createdAt`、`views` のみ。同期stateは `clipSync.recentSyncedAt` のみ公開し、`creator_id`、ゲームID、履歴、その他の内部state、認証情報は含めない
- `unavailable_at` が入った削除/非公開Clipは公開JSONから除外する。そのためログの `clip全期間バックフィル完了: total=...` はDB内総件数、Clip検索画面の件数は公開対象件数として差が出ることがある
- サブPCの実データをVercel公開ページへ反映する場合は、サブPCの `data/clips.sqlite` を元にJSONを生成し、`RukalunPage` の `main` へコミット・プッシュする

## Boomコマンドメモ
- `!boom` は既定で過去30日間、`!boom 7` のように1〜60の整数を付けた場合は指定日数分のアーカイブ配信を対象に、Twitch GraphQL の VOD チャプターからゲーム別の配信時間と総配信時間を集計する
- 数値以外、0、61以上、小数などは集計せず `⚠️ 使い方: !boom [日数]（1〜60の整数）` を返す
- ゲーム別合計が1時間未満のものは表示対象外
- 表示は合計時間の長い順で最大6件まで
- 返却文言は棒読みの長文読み上げを避けるため、先頭に `!` を付けて読み上げスキップ対象にする
- アーカイブ配信一覧のHelix取得は、Twurpleの既定100件paginatorを使わず、`Accept-Encoding: identity` を付けたHelix videos直取得で20件ページをcursor取得する。各ページは `Premature close` などの一時的な通信切断だけ再試行し、VOD単位のGraphQL取得は最大4本並列で実行する。結果は日数別に5分間メモリキャッシュする

## プロジェクト構成

```
src/
├── index.ts                       # エントリーポイント
├── config.ts                      # .env設定管理
├── bot.ts                         # Bot本体（Twurple統合）
├── git-manager.ts                 # Git更新検知・build・再起動
├── system-watcher.ts              # 定期監視（更新・再起動）
├── auth/
│   ├── auth-scope-sets.ts         # 必須OAuthスコープと再認可用追加スコープ
│   ├── scope-policy.ts            # スコープ不足判定
│   ├── token-manager.ts           # token validate/refresh
│   └── token-refresh-policy.ts    # refresh fallback判定
├── chat/
│   ├── command-cooldown-state.ts  # コマンド別クールダウン
│   ├── comment-count-formatter.ts # コメント数文言
│   ├── comment-speed-meter.ts     # コメント風速
│   ├── message-filters.ts         # コマンド判定
│   └── reply-emotes.ts            # AI/Raid返信へのTwitchエモート付与
├── commands/
│   ├── age.ts
│   ├── boom.ts                    # !boom 指定期間ゲーム時間集計
│   ├── bot-request-notes.ts       # チャット由来Bot改善要望メモSQLiteキュー
│   ├── clip-cache-store.ts        # Clip SQLiteキャッシュ
│   ├── clip-cache-sync.ts         # Clip同期/日次再走査
│   ├── clip.ts                    # !clip / !myclip / !clipsearch
│   ├── game.ts                    # !game VOD由来ゲーム候補
│   ├── manga.ts                   # !manga のランキング取得・作品選択
│   ├── mention-chat.ts            # @メンションAI会話
│   ├── mention-chat-memory.ts     # AIメンション用ローカルJSON/SQLite記憶
│   ├── mention-chat-mem0.ts       # 任意mem0補助記憶の検索/保存
│   ├── mention-chat-search.ts     # AIメンション用外部検索
│   ├── pvp.ts                     # !pvp フロントライン日替わりルール
│   ├── raid-info.ts               # Raid元配信情報文言
│   ├── random-commands.ts         # !weight / !height / !mood / !menu
│   ├── shoutout-introduction.ts   # OllamaによるRaid挨拶文生成
│   ├── shoutout.ts                # shoutout権限/キュー
│   └── stream-notify.ts           # !streamnotify
├── notifications/
│   ├── clip-recast-notifier.ts
│   ├── discord-webhook.ts         # Discord Bot/Webhook/Thread
│   ├── periodic-recommendation-notifier.ts # 配信中の定期おすすめコメント
│   └── stream-notifications.ts    # 配信開始通知Embed
├── streams/
│   ├── stream-summary-count-buffer.ts # コメント数/Raid数のデバウンス保存
│   ├── stream-summary-state-store.ts
│   └── stream-summary.ts          # 配信まとめ/Clip投稿/スレッド保証
├── docs/
│   └── clip-search-data-publisher.ts # Clip検索JSONの自動生成・commit/push
└── utils/
    ├── comment-state-store.ts
    ├── env-store.ts
    ├── logger.ts
    ├── process-restart.ts
    └── restart-state-store.ts
scripts/
├── export-clip-search-data.mjs    # RukalunPage向けClip検索JSON生成
├── bot-request-notes-web.mjs      # Bot要望メモ確認・status更新WebUI
└── anythingllm-memory-web.mjs     # AnythingLLM記憶の読み取り専用WebUI
ops/
├── mem0-oss-server/               # SUB AI Services用self-host Mem0 OSS REST wrapper
│   ├── Dockerfile
│   ├── app.py                     # FastAPI /memories /search /healthz / PATCH/DELETE
│   └── requirements.txt           # mem0ai OSS, Qdrant client, FastAPI
├── sub-ai-services/
│   └── docker-compose.yml         # Ollama/Whisper/SBVITS2/SearXNG/AnythingLLM/Qdrant stack雛形
└── searxng/
    └── settings.yml               # SearXNG JSON/Google設定
docs/
├── clip-search.html               # RukalunPageへの旧URL互換リダイレクト
├── index.html                     # RukalunPageへの公開ルートリダイレクト
└── typescript-bot-spec.html       # RukalunPageへの旧URL互換リダイレクト
../RukalunPage/
├── .github/workflows/pages.yml    # 旧GitHub Pages公開workflow（Vercel移行前）
├── assets/rukalun/                # Clip検索画面用の軽量画像と小アイコン
├── clip-search-data.json          # 公開用Clip検索データ
├── clip-search.html               # 新repo内の互換リダイレクト
├── index.html                     # Clip検索画面の正本
└── tests/page.test.mjs            # 公開HTMLと必須ファイルの検証
internal-docs/
├── twitchraid-bot-zukan.html      # 内部向けTypeScript版総合仕様書
├── ARCHITECTURE.md
├── COMMANDS.md
├── DESIGN_PATTERNS.md
└── TECH_STACK.md
```

## 10秒の配信動画を使うAI返信

通常の `!chat 質問` はテキストで返信します。配信画面や音声を確認してほしいときは `!chat 画面見て` と書きます。聞きたいことがあれば `!chat 画面見て、今何が起きた？` のように続けられます。`CHAT_AI_VIDEO_ENABLED=true` で配信中の場合、発言時刻から後の10秒を解析してから返信します。解析用の動画は一時録画し、Twitchの公開Clipは作成しません。動画全体から1秒ごとに10フレームを取り出し、既存Gemma 4の映像観測と音声の文字起こしをAnythingLLMへ渡して回答を生成します。映像観測が1回で収まる場合は、中間の要約生成を省きます。1秒より短い動きや小さな文字は正確に読み取れない場合があります。

録画はAIキューの待ち時間に入る前に開始します。返信には10秒の収録時間に加えて、配信映像の取得遅延と解析・生成時間がかかります。配信外や動画機能が無効の場合、または配信終了・配信ID変更・録画不足・広告・通信切断・解析失敗が起きた場合は、解析できなかったことを伝えます。

映像や音声から確認できた範囲を回答します。画面の細部が見えないなど、観測の限界を伝える回答はそのまま返します。別途調べものを頼まれた場合は、質問に応じて外部検索も行います。

| 設定 | 既定値 | 用途 |
| --- | --- | --- |
| `CHAT_AI_VIDEO_ENABLED` | `false` | 配信中の `!chat 画面見て` を有効化 |
| `CHAT_AI_VIDEO_ENDPOINT` | `http://video-analysis:8090` | 内部の動画解析API（`/v1/analyze-live` へ接続） |
| `CHAT_AI_VIDEO_TIMEOUT_MS` | `180000` | 録画・解析結果を待つ上限 |
| `CHAT_AI_VIDEO_MAX_PENDING` | `2` | 同時に受け付ける動画処理数 |

サブPCの専用サービスは外部へポートを公開せず、既存OllamaとWhisperを使います。原動画・画像・音声は処理終了時に削除します。旧 `CHAT_AI_STREAM_IMAGE_ENABLED` / `CHAT_AI_VISION_MODEL` とは別の機能です。[構築・確認・切り戻し手順](internal-docs/video-chat-runbook.md)を参照してください。

## 更新履歴

- **2026-11-29**: 11/25に2回あった終了コード1の停止は、コンテナと一緒にログが消えていて原因を追えなかった。再発時に原因が残るよう、未処理の例外・Promise失敗をスタックトレース付きでログへ書いてから終了するハンドラを追加し、Dokployで `/app/logs` を `E:\GitHub\twitchRaid\logs\dokploy` に保存するようにした
- **2026-11-29**: 本番が11/8に手動buildした旧image（f631631）のままで、push後のDokploy deployは旧imageを再起動するだけだった。Dokployアプリの取得元をGitHub `main`＋`Dockerfile` ビルドへ切り替え、24a588b（`!mangaadmin`）を本番へ反映した。新コンテナで `normalizeMangaSpecialUsers` の存在、Twitchログイン・EventSub購読・Clip同期の正常動作、再起動0回を確認済み
- **2026-11-15**: `!mangaadmin <ユーザー名>` でManga専用のリキャスト免除を付与・剥奪できるようにした。操作は配信者・モデレーター・既存の特別ユーザーに限定し、設定を保存して再起動後も引き継ぐ。
- **2026-11-08**: `!youtube` と定期案内の短縮URLを、正しいるっかるんYouTubeチャンネルへ転送する `https://is.gd/rukalun_youtube` に変更した。
- **2026-11-07**: `!chat 画面見て` で映像・音声を確認しても答えられない細部は、観測できた範囲で返し、自動検索と再生成の待ち時間を減らした。
- **2026-11-05**: 通常の `!chat` から動画待ちを外した。配信の映像・音声を使いたい場合は `!chat 画面見て` と書くか、その後に質問を続ける。
- **2026-11-03**: 配信中の `!chat` の解析区間を発言後30秒から10秒へ短縮。収録待ちを20秒減らし、解析する映像も30フレームから10フレームへ変更した。1回の映像解析で収まる場合は中間要約を省く。
- **2026-11-03**: 動画解析の完成済み要約が文字数目安を超えたときに返信全体が失敗する問題を修正。長い要約は文の区切りを優先して整形し、観測JSONの文字エスケープや空白だけの違いも許容する。
- **2026-11-03**: 配信中の `!chat` に、発言した瞬間から後30秒の動画と音声を解析して返信する任意機能を追加。通常のAI会話経路は維持し、動画は解析用に一時保存する。

- **2026-11-03**: `!manga` のおすすめ返信の先頭を `るかにゃんこ読書📖おすすめ rukkaEeeee ` に変更した。続けて作品名とURLを表示する。

- **2026-11-03**: 「明日は何の日？」「今日なんの祝日？」を初回から検索し、日本時間の対象日を明示して回答するようにした。記念日と国民の祝日を区別し、「調べて」と続けた場合も同じ依頼者の元の質問を引き継ぐ。不明な回答は「覚えていない」「初耳」「確信がない」なども無料検索の対象とし、検索後は過去の会話に引っ張られない専用セッションで回答する。

- **2026-10-30**: 配信中の定期おすすめコメントへYouTubeチャンネル登録案内を追加し、Clip検索・グッズ・YouTubeの3種類を順番に案内するようにした。管理者が配信外でも3種類を即時確認できる `!定期テスト` も追加した。
- **2026-10-22**: `!manga` のおすすめ返信を送信から7.5秒後に自動削除するよう変更した。
- **2026-10-05**: AIメンション会話で、性に関する用語の意味説明、性教育、恋愛相談、非露骨な軽い下ネタを話題や単語だけで一律拒否しないよう、直接Ollama、AnythingLLMのチャンネルsystem prompt、utility固定promptへ共通方針を追加した。回答は短く非露骨にし、露骨な性的描写と性的ロールプレイは生成しない。本番合成質問で質問文を繰り返すだけの回答を確認したため、用語の意味質問は最初の文で定義し、反復や聞き返しだけで終わらない条件も追加した。追加のモデル呼び出し、拒否検出、再生成処理は増やしていない。
- **2026-10-05**: AI会話の選択依頼で具体名を出さない回答や「〇〇」の仮置きを採用しないようにし、短い選択の追質問と修正生成へ同じ依頼者の会話文脈を渡す。店名付きメニューの選択は検索で候補を確認し、結果がある場合は過去配信の文書を混ぜずに回答する。未反映コメントの補助文脈は直近30分に限定し、古い反映失敗コメントの混入を防ぐ。台帳の保存期限と反映再試行は維持する。

- **2026-10-02**: `!manga` のおすすめ返信の表示時間を10秒から15秒へ延長した。返信送信から15秒後に自動削除する。
- **2026-10-01**: SUB AI ServicesのOllamaを0.35.0へ更新し、公式イメージのdigestを固定。Gemmaとnomicの既存モデル・設定を維持し、Decision API対応モデルの導入とBotの分類機能への接続は別途行う。
- **2026-09-19**: BotのTwitchエモート利用可否を定期的に再確認するように修正。サブスク有効中の文脈選択を維持し、期限切れ時に対象を制限、再加入時に自動復帰する。AI返信・Raid・`!7days` で使えないコードが文字表示される場合は通常の絵文字へ切り替える。

- **2026-09-09**: `!manga` を常時利用可能にし、`!mangaon` / `!mangaoff` とON/OFF関連設定を廃止した。旧 `MANGA_COMMAND_ENABLED=false` が残っていても無効化されない。一般ユーザー共通の1時間制限、`CLIP_SPECIAL_USERS` の無制限利用、`!reset`、10秒後自動削除は維持する。
- **2026-09-08**: `!manga` を一般ユーザー共通で1時間に1回へ制限し、`!clip` と同じ `CLIP_SPECIAL_USERS` は無制限にした。成功時刻を保存して再起動後も引き継ぐ。管理者専用 `!reset` で `!clip`・`!myclip`・`!manga` のリキャストをまとめて解除し、予約済みのClipリキャスト復帰通知も停止できる。
- **2026-09-05**: AnythingLLMの未反映コメント取得は既存索引で最大32行を先行取得し、少量なら全候補を並べ替えて返すように変更。候補が多い場合は従来の順序付き取得へ戻し、全候補の並べ替えによる遅延を避ける。キュー件数と最古時刻は1回の集計で求め、配信別コメントの取得・埋込確認には`stream_id / accepted_sequence`索引を追加した。コメントの表示順・チャンネル分離・保存期限・再試行・AI回答の設定は維持する。合成台帳の公開API比較は`npm run perf:anythingllm-ledger -- --baseline-module <変更前モジュール>`で実施する。
- **2026-09-04**: Twitch EventSub WebSocketが異常切断後に古い`stream.online` / `stream.offline`購読を残し、同一type・conditionの上限3件へ達してHTTP 429を繰り返す事象へ自動復旧を追加。上限を示す正確な429だけを対象に、専用EventSub認証で同一配信者・対象2type・`enabled`・`websocket`に一致する購読を全件再照合して削除し、再取得で0件を確認してからlistenerを1回だけ作り直す。404は削除済みとして扱い、一覧・削除・再確認の失敗、置換listenerでの再発、または15秒のAPI timeout時は追加復旧せず60秒Helix pollだけで継続する。意図しないWebSocket切断はerror本文・user IDを出さず種類だけWARNへ記録する。
- **2026-09-03**: `!pvp` コマンドを追加。パッチ7.5以降のフロントライン8日ローテーションを2026-04-29 JST基準で計算し、毎日0:00 JSTに切り替えて `今日のフロントライン：正式ルール名` を返す。実行時の外部HTTP取得は行わず、参照サイト停止時も固定コマンドとして応答する。`!help` の基本コマンド一覧にも追加した。
- **2026-09-03**: `!pvp` の返信へ翌日のルールも追加し、`今日のフロントライン：正式ルール名 / 明日：正式ルール名` の1チャットで予定まで確認できるようにした。
- **2026-08-28**: るっかるんページをVercelへ移行。`!site`、配信中の定期Clip案内、twitchRaid側の旧互換HTML 3ページのredirect/canonical/手動リンクを `https://rukalun-page.vercel.app/` へ統一した。旧互換ページは従来どおり検索queryを転送先へ引き継ぐ。
- **2026-08-23**: 検索0件の確認用 `!chat codex-no-result-probe-7704a15について調べて` で、AnythingLLMが質問中の構造化IDを回答へ引用すると英語一般語filterが初回・再生成の両方を拒否し、チャット送信なしで終了していた問題を修正。質問文に実在する数字・ハイフン・アンダースコア・プラス記号を含むLatin IDだけを引用許可し、通常の小文字英単語や質問にない英語一般語の修正・拒否は維持する。
- **2026-08-23**: 外部検索が `no_result` の時にBot側の固定文を即送信していた分岐を廃止。`searchReason=no_result` / `AIメンション会話外部検索は未適用: reason=no_result` の診断は維持し、検索文脈なしの通常AI生成へ継続する。
- **2026-08-23**: `!chat 地震の最新情報を教えて` でSearXNGが候補を返しているのに、検索語 `地震の最新情報` の連続完全一致を要求して全件除外していた問題を修正。自然な `Xの最新情報` を `X 最新` へ限定正規化し、対象語と `最新` の両方がある結果だけを従来の厳格判定で採用する。
- **2026-08-22**: `!manga` はDLsiteの男性向けコミック日間ランキング（`https://www.dlsite.com/maniax/ranking/day?category=comic`）と女性向けコミック日間ランキング（`https://www.dlsite.com/girls/ranking/day?category=comic`）を並列取得して候補を統合する。片方のランキング取得が失敗しても、もう片方が取得できればおすすめを返す。返信形式、ON/OFF切替、10秒後自動削除は変更しない。
- **2026-08-16**: PC再起動後にAnythingLLMとWSL内HTTPは正常なのに `http://192.168.0.99:3220/` だけ到達不能になった再発を修正。起動時portproxy更新の対象から3220/3221が漏れ、IP HelperがRunningでもLAN listenerが作られていなかった。追跡可能な更新scriptで3220/3221を現在のWSL IPへ張り直し、全公開mapping/FirewallをLAN IP・LAN subnetへ限定する。keepaliveは設定済みmappingのlistener欠落だけを60秒間隔で検出してIP Helperを限定的に自己修復する。`npm run verify:anythingllm-lan-ui` はLAN経由の `/api/ping` がHTTP 200かつ `online=true` かを本文・credential非表示で確認する。
- **2026-08-11**: `アップルウォッチの充電時間って何時間かかる？` と、その直後の `!chat 調べて` がSearXNGの関連結果を全件棄却していた問題を修正。充電時間の質問を初回検索候補にし、会話的な時間質問と製品名表記を `Apple Watch 充電時間` へ正規化して、初回と対象省略の追質問の両方へ検索結果を渡すようにした。
- **2026-08-09**: 配信要約が一部leafの不正JSONで全体失敗していたため、初回生成とJSON修復の両方が不正なleafだけを8→4→2→1コメントへ分割して再生成し、各段階でschemaと出典event IDを再検証するようにした。1コメントでも不正なら従来どおりfail-closedにする。あわせて、旧100コメントleafの一時imageが現行8コメントleafの中間cacheを読んで`node_input_conflict`になった事象に対し、未完成streamの中間nodeだけを1回再構築して再開できるようにした
- **2026-08-09**: `!manga` のおすすめ返信へ、選ばれたDLsite作品のURLを追加。ランキング内の相対リンクは絶対URLへ変換し、`今日のおすすめ漫画：作品名 URL` の1チャットで表示する。既存のON/OFF切替と10秒後自動削除は維持する。
- **2026-08-09**: AIメンション会話のsystem promptと通常・再生成promptで、一人称を `私` に固定し、自称として `俺` / `僕` とそのひらがな・カタカナ表記を使わないルールを明示した。最終採用境界でも助詞などを全カタカナで連結した表記を含む違反を検出し、直接Ollamaは専用prompt、AnythingLLMはutility workspaceで1回だけ再生成し、なお違反する返信は送信しない。質問中と同一の語句・作品名を明示的に引用する場合、`下僕` など別の語に含まれる場合、敬称と句読点で明確なユーザー表示名の呼びかけだけ該当表記を維持する。
- **2026-08-02**: `!menu` の候補を70種類から170種類へ拡張。既存の定番料理に加えて、和食・鍋・ご当地料理・洋食・韓国/アジア料理・中東やアメリカなどの各国料理を追加し、返信形式 `今日のおすすめ：料理名` は維持した
- **2026-07-28**: SearXNG検索を単一のBing固定から、Yahoo! JAPANをXPathで取得する `yahoo japan` とBingの複数エンジン構成へ変更した。サブPC本番契約は `CHAT_AI_SEARCH_ENGINES=yahoo japan,bing` とし、実機で空結果だったGoogleとCAPTCHAになったDuckDuckGoは検索対象から外す。明示地域を含む今日・明日の天気で初回結果が不一致だった場合は、同じ全体deadline内で送信queryだけを `地域 天気` へ1回緩和し、元の相対日・地域はtenki.jpの予報日と地域境界の検証に保持する。隔離した実機probeでは複合検索で天気20件、ネタバレ17件を取得し、現行Bot関数で両方とも2回連続 `found` を確認した。
- **2026-07-28**: `!chat 呪術廻戦のネタバレを調べて` でSearXNGが10件返しているのに検索語不一致で全件棄却し、検索文脈があってもAnythingLLMが「詳しくない」「外部検索する能力がない」と拒否していた問題を修正した。検索語を `呪術廻戦 最終回 結末 ネタバレ` へ補完し、不関連結果を一件ずつ除外してから上限件数へ収める。channel workspaceのRAGを最初に通し、検索済みの回答だけが拒否表現になった場合はutility workspaceで同じ結果を事実限定再要約する。あわせて `Web検索して、あしたの大阪の天気を調べて` を `大阪 明日 天気` へ正規化し、明示的なネタバレ検索でSearXNGが一時的に不一致結果だけを返した場合は同一queryを1回だけ再試行し、天気は明示地域がある場合だけ送信queryを `地域 天気` へ緩和して再試行する。tenki.jpのJST翌日日付と `tomorrow-weather` 節を検証した天気・最高・最低気温だけで送信直前補正する。AnythingLLMの `@agent` はWebUI用に維持するが、通常RAGと処理時間を安定させるためBot全質問には固定付与しない。失敗済みの配信知識jobは自動再開を6時間間隔に制限し、5分周期の再試行が単一並列のOllamaを占有して通常チャットをタイムアウトさせないようにした。配信終了直後と明示的な個別再実行は従来どおり即時実行する。
- **2026-07-27**: `!chat 今日の天気を教えて` が検索0件、または検索後も「天気は知らない」と返る問題を修正した。自然な情報依頼の末尾を検索語から除く際に `教えて` だけでなく直前の助詞 `を` も同時に除き、`今日の天気` としてSearXNGへ送る。さらに日本語の `今日の天気` を一語の完全一致として要求していた関連度判定を天気検索だけ補正し、相対日は無視しつつ明示地域と `天気` は必須にした。検索スニペットが予報サイトの案内だけで具体値を持たない場合に備え、許可したHTTPSのtenki.jp日別ページからJSON-LDの地域、今日の予報、最高/最低気温、予報日だけを既存上限内で取得し、予報日がJST当日と一致する時だけchannel workspaceのRAGを維持したままAnythingLLMへ渡す。AnythingLLMが不明表現を返すか具体値を落とした場合だけ、送信直前に同じ構造化予報から全項目入り返信へ補正する。検索0件固定返信で終了しないこと、別地域・前日データを採用しないこと、具体的な予報値をBot経由で必ず送ることを単体・統合テストで固定した。
- **2026-07-26**: AI会話の固定ルールを毎回のuser messageへ重複させず、AnythingLLM channel workspaceの`openAiPrompt`へ移した。既存workspaceでも初回アクセス時の所有確認後に期待system promptと一致しなければDeveloper APIで同期し、応答のname/slug/promptが一致しない場合はfail-closedにする。通常メッセージはチャンネル、表示名、ログインID、発言と必要な動的文脈だけに縮小し、取得文書・配信要約を具体的な事実資料として優先する指示を固定化した。実機では通常`chat` modeが古い配信要約を優先したため、前回/直前/最近の配信まとめだけは隔離knowledge sessionの`query` modeへ切り替え、`ended_at`最大の要約を選ぶ指示を追加する。Bot側の最終出力検査は維持する。
- **2026-07-26**: AnythingLLM経路の回答差を追跡できるよう、`CHAT_AI_PROMPT_REPLY_LOG_ENABLED=true`時に元質問・最終返信をコンソールへ、実際の構築済みprompt・AnythingLLM生回答全文を日次ファイルへ同じrequest IDで記録する診断ログを追加した。
- **2026-07-26**: AnythingLLM標準UIでは本文を確認しにくいため、LAN内限定の読み取り専用記憶閲覧WebUIを追加した。全コメント台帳、配信要約、出典付き事実、取込状態をタブと全文検索で確認でき、SQLiteはread-onlyで開き、変更・削除APIを持たない。本番URLは `http://192.168.0.99:3221/`。
- **2026-07-26**: AnythingLLM完全移行の本番仕上げとして、Ollama thinking対応モデルが配信知識JSONの出力枠を使い切る問題を修正した。固定AnythingLLM 1.15.0を土台に通常・streaming双方へ`think:false`を明示する派生イメージを追加し、呼び出し箇所が2件でなければbuildを停止する。さらにモデルが`source_event_ids`の閉じ角括弧だけを落とす既知の構文を限定補正し、補正後もローカルevent ID以外の出典、空fact、過大値は従来どおり拒否する。
- **2026-07-26**: AnythingLLM切替後に`!chat`が返信しない問題を修正した。AnythingLLMが拡張子なしのraw文書名へ自動付与する`.txt`をBot側の所有確認でも同一文書として扱い、保存成功を`invalid_response`として再試行し続けないようにした。また、AnythingLLM経由のOllama返信先頭に付く完結済み`<think>...</think>`だけを安全検査前に除外し、完成済み日本語返信を誤って`policy_rejected`にしないようにした。閉じていない思考タグや、除去後の返信に対する従来の英語・歌唱・文字数ポリシーは引き続きfail-closedで検査する。
- **2026-07-25**: AI会話を`Twitch Bot -> AnythingLLM -> Ollama`へ段階切替できるようにした。通常コメント、コマンド、Botメンション、`!chat`、actionを発言者によらず先にSQLite台帳へ受理し、安定したbatch文書として再試行可能にupload/embedする。原文は既定365日後にunembed、原本削除、ローカル本文消去を再開可能な段階で実行する。配信終了時は最終watermarkを同期固定し、全原文反映後に決定的な階層要約と出典付き事実を無期限文書化する。既存SQLite/mem0のactive記憶は、候補・無効・削除済みkeyを復活させない冪等snapshot移行にした。固定コマンドはBot内に維持し、shadow-write、AI read、配信知識を独立フラグで切り替えられる。全53ファイル708件、Mem0 10件、build、lint、差分チェックを通過した。
- **2026-07-25**: 本番Botへ未接続のAnythingLLM隔離PoCを追加した。`1.15.0`とimage digestを固定し、外部portなしで既存Ollama、nomic埋め込み、Qdrant、SearXNGへ接続する。API keyはmode `0600`のファイルで渡し、合成文書のworkspace作成、upload/embed、検索付きchat、unembed、文書/workspace削除をDeveloper API契約テストで2回確認した。初回14.66秒、常駐後4.92秒、idle RAM 220.1MiB、storage 412KiB。PoC停止中も既存Botは同一container・1/1・restart 0で、固定コマンド16件が成功した。storage backupは全6ファイルの名前・SHA・368,328 bytes一致とSQLite integrity `ok`を確認した。
- **2026-07-20**: 記憶に専用形式を要求しないよう、`趣味は釣り`、`辛いものは苦手`、`カレー好きなんだよね` などの自然な発言から、発言者本人の安全で安定したプロフィール・嗜好を抽出し、最初の観測でactive化するようにした。Botや他人についての事実は従来どおりcandidateから既定2観測で昇格するため、第三者情報を1発言で確定しない。質問、一時情報、否定・伝聞、指示語だけや第三者に見える曖昧な好悪文、年齢/居住地/本名等の一人称PII、秘密情報、プロンプト注入はfail-closedで拒否し、通常コメントでは返信・追加Ollama呼び出しを行わない。曖昧な明示記憶依頼の固定返信も、key=value形式ではなく自然な文章で具体化してもらう案内へ変更した。
- **2026-07-20**: DokployのAI会話診断が、表示側とアプリ側の時刻/level二重表示、静的prompt規則15行の毎回展開、長い接頭辞の反復で読みにくかったため、Consoleを `AI会話診断` / `質問` / `回答` の3レコードへ要約した。参考メモ・履歴・検索は本文ではなく有無だけを示し、構築済みprompt/reply全文は日次ファイルだけに残す。強制検索・再生成時もConsoleには最終採用回答だけを出し、未採用回答や未送信fallbackは日次ファイルだけに残す。診断ON時の直後の応答INFOも送信境界metadataだけにし、固定返信・検索0件・診断OFFの本文ログは維持した。あわせてConsoleからアプリ時刻を外し、日次ファイルの時刻/levelは維持した。
- **2026-07-20**: `!chat タン塩？塩タン？` の直後に `!chat 調べて？` または `!chat どっちが正しいのか調べてほしい` と送っても、直前の話題を検索しない問題を修正。対象を省略した検索依頼だけ、同じ依頼者による安全な直前AI会話発言を検索語へ使い、会話履歴と検索結果を同じ回答promptへ渡す。複合比較検索がノイズだけなら両対象を個別に並行検索し、両方の根拠が揃った時だけ回答生成へ進む。別ユーザーの割込み、unsafeな直前発言、複数の独立質問を検索へ誤転用しない回帰テストも追加した。
- **2026-07-18**: 本番で `!chat るっかの曲作って` と `!chat 明るい感じでるっかの曲を作って` が「詳しく教えて」「リクエスト待ってる」と追加質問だけを返し、曲を作らなかった問題を修正。歌唱判定が `歌って` / `うたって` に偏って `曲作って` を認識しておらず、生成後も指示遵守を検証していなかった。`曲を作って` / `歌詞を書いて` まで判定を広げ、歌詞返信は `【歌】` 開始を必須にし、説明や聞き返しなら不合格として専用promptで1回再生成する。実Gemmaへの無送信probeは3回すべて `【歌】` から始まる歌詞だけを返した。
- **2026-07-18**: `!chat 森のくまさんの替え歌を調べて、うたって` の検索成功後に、Gemmaが動画紹介と追加質問だけを返して歌わなかった問題を修正。歌唱依頼では検索結果の要約より実行指示を優先し、既存歌詞の推測・転載はせず、検索した題材を使った短いオリジナル歌詞を追加質問なしで返すprompt契約を追加した。同じ本番Gemmaへの無送信canaryで実際に短い歌詞が生成されることを確認した。
- **2026-07-18**: `!chat 森のくまさんの替え歌を調べて、うたって` が本番で `searchReason=no_result` となる問題を修正。SearXNGと検索設定は正常だったが、検索後の追加依頼まで検索語へ含め、さらに `森のくまさんの替え歌` ではBingが「森」だけのノイズを返していた。読点以降を除外し、末尾の `の替え歌` を検索用の語区切りへ直して `森のくまさん 替え歌` を送る。同じ本番環境でこの検索語なら関連結果を取得できることを確認し、`tests/commands/mention-chat-search.test.ts` に実結果の表記差を含む再現テストを追加した。
- **2026-07-18**: 配信 `316182008817` は22:28:42 JST開始に対し、Discord開始通知が01:27:45 JST作成となり約2時間59分遅延していた。本番ログでは22:39のBot検知から約1分ごとにDiscord履歴API 429が続き、`startMessageId=none` のまま履歴走査が開始通知自体を塞いでいた。配信検知の主経路をTwitch EventSub WebSocketの `stream.online` / `stream.offline` に変更し、60秒ポーリングを接続断・購読失敗時のfallbackとして残した。EventSub用APIは配信者IDを条件にしつつ、実際のBotユーザートークンを供給・更新する認証adapterを使う。新しいstream IDを初めてstateへ保存した時だけ開始通知を履歴走査より先に送り、送信結果が不明な再試行では従来どおり厳格な履歴照合へ戻るため、即時性と二重通知防止を両立する。EventSubとポーリングが重なった状態確認はsingle-flight化し、重複イベント受信時は完了後に再確認する。対象テストは `tests/bot-stream-notification.test.ts`、`tests/streams/stream-summary.test.ts`、`tests/streams/eventsub-auth-provider.test.ts` に追加した。
- **2026-07-17**: サブPC本番のAI会話・Raid・共通Ollamaモデルを `gemma4:e4b-it-qat` へ切り替え、mem0の未使用時LLM設定も同モデルへ揃えた。Dokploy application/ComposeとSwarm serviceは変更前に `/home/mlove/dokploy/backups/twitchraid/gemma4-switch-20260717T221730Z` へ権限600で保存し、Botはupdate/rollback `stop-first`、mem0はupdate `start-first` / rollback `stop-first` を維持した。起動prewarmは13.9秒、Gemma/nomic同時常駐はGPU使用6192MiB・空き1798MiB、read-only canaryは約52〜54 tokens/s、mem0検索3件、URL完全一致、Qwen不在を確認した。一方で画面のない配信内容とRaid感想を補う既知の捏造傾向は再現したため、後続のprompt/回帰テストで抑止する。切替後20回評価4セットの生成p95は751.51〜770.54msで、全6サービス1/1、task不変、restart/error 0だった。評価器にはBotの3モデル設定とmem0のLLM/embed/infer設定をfail-closedで照合する契約も追加した。rollback用Qwenは削除せず保持する。
- **2026-07-16**: 22:40の配信開始時にDiscord履歴APIが429となって開始通知を作れず、02:56の配信終了後もpendingまとめのスレッド復旧が開始通知の新規作成を許したため、429が解けた09:40に終了済み配信の開始通知と終了まとめが連続投稿された。本番stateの開始・終了時刻、Discord message Snowflake、Botログを突き合わせて再現し、配信中の429解除後再試行は維持したまま、active stateの終了処理とpending再試行では既存スレッド／orphanの再利用だけに限定した。履歴走査中に配信が終了するin-flight競合も送信直前の最新state gateで中止し、終了後に開始通知を新規作成しないactive／pending／競合回帰テストを追加した
- **2026-07-15**: Dokployの永続envで約60行分の設定が `TWITCH_CLIENT_ID` 1項目へ文字列 `\n` 連結され、`nyme_ia` が `MANGA_ADMIN_USERS` から外れた実効値になり、broadcaster IDとOAuth client情報も欠落していたため、`!mangaon` の管理者判定とmanga返信の10秒後削除が同時に動かなくなった。`Config` で連結ブロックを個別キーへ復元し、独立envと `runtime.env` を優先する回帰テストを追加した。Bot dispatcherでは `nyme_ia` の `!mangaon`、Bot API返信ID取得、9.999秒時点未削除、10秒時点削除を統合テストで固定した。本番のDokploy DB/Swarm envも90個の独立キーへ正規化してmangaをONへ戻し、OAuth HTTP 200、送信/削除スコープ有効、接続成功、起動後ERROR 0を確認した
- **2026-07-15**: SUB AI Servicesの実測ボトルネックを改善した。Ollama約29.0GBとWhisper/SBVITS2共有Hugging Face cache約6.6GBを `/mnt/c` からWSL ext4へ同一バイト数・ファイル数で先行移行し、`OLLAMA_MAX_LOADED_MODELS=2` / `OLLAMA_FLASH_ATTENTION=1`、SearXNG接続再利用300秒、mem0起動時初期化を反映した。Windows Scheduled Taskは、portproxy失敗で常駐を止めない追跡スクリプトへ切り替え、PowerShell 5.1でparam既定値内の `$PSScriptRoot` が空になる実機不具合も回帰テスト付きで修正した。commit `48da5e5` のmem0 image digestは `sha256:cd3be6ece41455174fa9d24324ed9669d1075f6f3452a8fd1faf1952e4ec2f12`。コールドqwen空preloadは80.2秒から50.0秒へ37.6%短縮し、20回連続p95は生成1601.35→556.40ms、embed 163.83→34.84ms、mem0 132.33→40.67ms、SearXNG 818.30→254.24ms。固定回答、768次元embed、mem0 score閾値、検索結果を全件検証し、6サービス1/1、qwen/nomic同時常駐、task不変、restart/error 0、実チャット送信・mem0書込み0を確認した
- **2026-07-13**: 性能最適化commit `c4a10b3` をサブPCのSwarm service `twitch-raid-apcz9n` へ反映した。クリーンbuildした `localhost:5050/twitch-raid-apcz9n:c4a10b3` / `:local` はdigest `sha256:45835d8d36951f66e47564d213f8bc2d392b3d982bbd528e9944433d7f439c6c`。本番Clip DBは2,802件（利用可能2,782件）で3つの候補順複合indexとcovering index利用を確認し、200回平均は全件3.04ms、作成者ID絞込2.70ms、検索5.63msだった。反映後はservice 1/1、revision一致、restart 0、WARN/ERROR 0、Bot起動・Twitchログイン・Clip全期間同期完了、prewarm失敗0を確認した。
- **2026-07-13**: 性能評価器で固定した通常チャット/コメント風速/Clip選択を動作不変で最適化した。Bot起動時にメンションaliasの検出・除去Regexを1回だけcompileして全通常コメントで再利用し、コメント風速は期限切れごとの `Array.shift()` をhead index付き配列へ変更した。Clip SQLiteは `unavailable_at / creator / created_at DESC / id ASC` の候補順複合indexへ移行し、先頭wildcard検索は新indexによる不利な走査を避ける。旧実装と同じ公開APIをbatch交互実行した独立計測では、メンション検出24.71〜29.65倍、高流量コメント窓113.00〜138.80倍、通常100件/秒2.26〜3.12倍、5万件Clip全体6.66〜6.93倍、作成者絞込21.68〜22.38倍、検索1.07〜1.26倍。500件upsertは複合index維持により旧比0.84倍（約16%低下）、5万件DBの初回migrationは約240ms、active page容量は約16.6MB→20.7MBになるが、読み取りホットパスを最優先する意図的なトレードオフとした。duplicate/NULL日時、乱数3種、履歴partial/all fallback、creator ID/名前/併用、検索履歴の17互換比較とindex方向/実行計画を検証し、対象89件、全体44ファイル584件、Mem0 6件、build/lint、独立レビュー `APPROVE / CLEAR` が通過した。
- **2026-07-13**: 通常チャットのBotメンション検出、コメント風速のスライディング窓、Clip SQLiteランダム選択を同一条件で比較する `npm run perf:hot-paths` を追加した。合格条件は、メンション検出5倍以上、20万件高流量コメント風速20倍以上、5万件Clipランダム選択2倍以上、作成者絞込5倍以上、Clip検索の性能劣化なし、かつ選択結果と対象回帰テストが完全一致すること。実装前のREDではcompiled matcher未実装、候補順複合index未実装を確認した。
- **2026-07-11**: `streamId=316151050737, startMessageId=none` のまま配信まとめスレッドを保証できなかった事象を調査し、直前配信終了38秒後に同じタイトル・別streamIdで始まった配信に対して、Discord側には同名スレッドが既に存在することを確認した。state IDだけでなくDiscordのactive/public archivedスレッドと開始通知履歴を厳格に走査し、完全一致スレッドまたはorphan開始通知を再利用し、完全なno-match時だけ新規作成する回帰テストを追加した。履歴不完全時のfail-closed、Webhook起点メッセージのスレッド化、message ID先行永続化、同一key single-flight、429/指数backoffも契約化した
- **2026-07-11**: 初回code reviewの `REQUEST CHANGES / BLOCK` で、Bot POST応答喪失時の即Webhook fallback、thread作成429のbackoff欠落、履歴GETの無期限待機、cursor非進行時の最大page連打、手動/自動state競合、本番Swarm `start-first` overlapを検出した。追加TDDで、確定403だけのfallback、曖昧失敗後のorphan回収、thread作成typed error、15秒lookup timeout、cursor循環検出、最新手動ID保護を固定し、deploy前にDokploy/Swarmをreplica 1・`stop-first`へ永続化する
- **2026-07-11**: 最終cleanup/code reviewで、本番typed errorとgeneric fixtureのずれ、message起点thread ID不一致の許容、thread作成失敗後GETのtimeout/429欠落、raw titleとtrim済みEmbed titleのずれ、絵文字を分断するUTF-16切詰めを検出した。追加TDD後、保存済みIDのtyped 404だけ履歴復旧へ進め、source message/thread IDの完全一致、Bot/thread API共通15秒budget、実payload Embed identity、全経路のcode-point-safe thread名へ統一した。最終検証は対象78件、全体581件、Mem0 6件、build/lint、UltraQA dynamic E2E Cycle 3、ai-slop CLEAR、code review APPROVE/CLEAR
- **2026-07-11**: commit `366db8f` をサブPCへ反映し、Dokploy DBとSwarm serviceをreplica 1・update/rollback `stop-first`へ永続化した。旧container終了から新container開始まで約630ms空き、process overlapなし。未投稿stream `316151050737` は同名既存thread `1525135703984443514` を復旧し、終了まとめ `1525365421887324160` を同threadへ投稿してstate `posted` になった。Discord履歴上の追加開始通知と新規threadは0、起動後の配信まとめ警告・WARN/ERROR/FATAL・container restartも0
- **2026-07-11**: Ollama改善の最終本番revisionは `21a199e1ca1cb6fa06fb40296387a4221999f540`、imageは `localhost:5050/twitch-raid-apcz9n:21a199e`（digest `sha256:6d3fc23d2374ea72eb3e8501684a57580a50ac77b361655b5aa35da0bdf91ec2`）。Dokploy/Swarmへ `CHAT_AI_PREWARM_PRIME_ENABLED=true`、`CHAT_AI_MEM0_SEARCH_PREWARM_ENABLED=true`、`CHAT_AI_MEM0_TIMEOUT_MS=10000` を永続反映した。cold直列probeはqwen空preload 80.2秒→代表prime 35.0秒→nomic embed 18.7秒→mem0検索1.82秒で、evict/load失敗/OOM/restartは0。最終代表query反映後の通常起動は0.92秒→1.54秒→0.11秒→0.15秒、mem0実質問20回は初回206ms・p95 141ms・20/20成功、好物メモは3/3、最初の生成は2.49秒だった。修正前の最初の実生成39.8秒、mem0初回6005ms・19/20、好物1/3から改善した。00:55:26〜01:10:51 JSTの15分25秒・32サンプルは主要5サービス5/5、revision固定、qwen/nomic 2model、GPU 7891MiB、Bot/Ollamaエラー0、再起動0。実チャット送信、記憶書き込み、秘密値出力は行っていない。
- **2026-07-11**: 起動後最初の実回答が39.8秒、最初のmem0検索が6.36秒かかる一方、再実行は回答2〜3.5秒・mem0 122〜409msだったため、空preloadだけではprompt評価とmem0全経路の初期化が不足すると切り分けた。固定非機密の代表AIメンションpromptによる1token prime、起動時だけのmem0 `/search` prewarm、再接続時の起動専用処理抑止、上流失敗時の下流prewarm抑止をTDDで実装した。保存済み好物の直接質問が3回中1回しか値を明示しなかったため、参考メモを命令ではない事実正本として扱うprompt契約と主生成temperature 0.2も追加した。新契約とQA追加分は対象4ファイル97件、全体44ファイル539件、Mem0 OSS wrapper 6件、build、lint、`git diff --check` がgreen。全体回帰で旧参考メモ指示全文へ依存していたmemory上限テスト1件は、`参考メモ:` の次行から `条件:` までという本来の境界で抽出するfixtureへ補正し、同テストファイル78件も再通過した。QA差し戻しでprime HTTP 500時の下流停止、intervalの空generate→embed順、mem0 API key header、mem0 HTTP 500時のfail-open・チャット0・秘密/応答本文非ログも固定した。追加の実GPU probeで、8tokenの起動query後も14tokenの初回記憶質問だけ埋め込みが6.362秒かかることを確認したため、起動時queryを実際の14token固定代表質問 `好きな食べ物なんだっけ？` へ変更した。本番は未知のtoken形でも記憶を落とさないよう `CHAT_AI_MEM0_TIMEOUT_MS=10000` を使う。独立レビューは `APPROVE / CLEAR`。
- **2026-07-10**: Stage 3でqwen/nomicを同時cold prewarmしたところ、Ollamaがqwenの予測6.3GiBを確保するため先にnomicをevictし、qwenも90秒のclient timeoutでロード中断して `ollama ps` が0件になった。promptなし・生成tokenなしの手動直列preloadでqwen 58.8秒、続くnomic 3.7秒、2model常駐へ復旧した。回帰testをqwen完了前はembedを開始しない契約へ変更し、prewarm既定timeoutを180秒にするTDDへ戻り、修正前は対象2ファイル35件中2件red・既存33件green、直列化後は対象3ファイル41件greenを確認した。全体44ファイル530件、Mem0 OSS wrapper 6件、build、lint、`git diff --check` も再度green。
- **2026-07-10**: Stage 2本番probeで `nomic-embed-text` の初回 `/api/embed` が24.8秒、Botのmem0 timeoutが6秒、常駐後が164〜186msと判明した。再起動後の最初の記憶質問だけmem0文脈が抜ける問題を防ぐため、`CHAT_AI_MEM0_EMBED_PREWARM_ENABLED` / `CHAT_AI_MEM0_EMBED_MODEL` と起動直後/定期 `/api/embed` prewarmを追加した。固定の非機密 `warmup` だけを送り、生成prewarmと同時開始し、失敗はfail-openにする。`tests/commands/ollama-prewarm.test.ts`、`tests/config.test.ts`、`tests/bot-periodic-recommendation.test.ts` に回帰testを先行追加し、旧実装で3ファイル41件中6件red・既存35件green、実装後は41件greenを確認した。全体44ファイル530件、Mem0 OSS wrapper 6件、build、lint、`git diff --check` もgreen。
- **2026-07-10**: Ollamaまわりを記憶精度・回答精度・応答性能の3軸で改善した。関連度/主体分離、local authorityと削除/上限退避tombstone、mem0 score閾値0.5・欠損score拒否・短い挨拶等のrecall gate、local+mem0全体文字数上限、mem0/初回検索の並行取得、検索 `failed` / `no_result` 分離と同一requestの失敗検索再試行抑止、SearXNG不一致ノイズ除外、Ollama `num_ctx=4096`・成功/失敗共通request ID・本文なし性能指標、tokenを生成しないpreload、Ollama serviceのkeep-alive/parallel/context既定を実装した。一人称は現在のTwitch loginだけを本人主体として扱い、食べ物/ゲーム/話し方/呼び方/名前を含む主体resolverをlocal/mem0で共有する。TDDでは旧実装に対し対象8ファイル209件中、新契約46件のredと既存163件のgreenを確認してから実装し、レビュー差し戻し境界もred→greenで追加した。最終検証は対象8ファイル220件、Mem0 OSS wrapper 6件、全体44ファイル526件、build、lint、`git diff --check`、Stage 1 rollback probe、ビルド済みdist敵対probe、秘密値scanがすべてgreen。UltraQA Cycle 1で巨大な有限metricsが丸め時にInfinityになる境界を検出し、`Number.MAX_SAFE_INTEGER` 上限と丸め後finite検査をTDD追加してCycle 2で解消した。統合時に直した4件は、照会文と期待メモの不一致、再利用不能な`Response` mock、既存の記号除去後出力、Node Buffer pool全体を返すmockというfixture/mockの実態補正で、独立レビューもTDD契約の弱体化なしと判定した。コードレビューは2回Ralplanへ戻した後、Architect/Criticとも最終 `APPROVE / CLEAR`。本番反映結果は同日の作業メモへ追記する。
- **2026-07-09**: `!work` コマンドを追加し、Twitchチャットで `るっかるん、今日もお仕事気を付けて、いってらっしゃい` を返せるようにした。`!help` の基本コマンド一覧にも `!work` を追加し、対象テストは `tests/bot-help.test.ts` に追加した。
- **2026-07-09**: `!die` コマンドを追加し、Twitchチャットで `簡単に死んでたまるかッ🧟` を返せるようにした。`!help` の基本コマンド一覧にも `!die` を追加し、対象テストは `tests/bot-help.test.ts` に追加した。
- **2026-07-09**: 7 Days to Die用コマンドを `!7days` に変更し、Twitchチャットで `7DAYS持ってるチャネポでリスナーさんも色々出来るので遊んでみてね https://imgur.com/a/w9Y9GbN rukkaEeeee` を返せるようにした。`!help` の基本コマンド一覧にも `!7days` を追加し、対象テストは `tests/bot-help.test.ts` に追加した。
- **2026-07-07**: Bot要望メモdigestの既定出力をDiscord本文投稿からMarkdownファイル保存へ変更した。`BOT_REQUEST_NOTES_DIGEST_ENABLED=true` の時は未対応要望を `BOT_REQUEST_NOTES_DIGEST_FILE_PATH`（既定 `data/bot-request-notes-digest.md`）へ書き出し、回収作業ではこのファイルを読んで対応する。Discordへも出したい場合だけ `BOT_REQUEST_NOTES_DIGEST_DISCORD_ENABLED=true` を設定する。対象テストは `tests/commands/bot-request-notes.test.ts`、`tests/config.test.ts`、`tests/bot-periodic-recommendation.test.ts` に追加/更新した。
- **2026-07-07**: Bot要望メモdigestがBot API投稿で `Discord bot message failed: 403` になった場合、`DISCORD_WEBHOOK_URL` が設定済みなら同じdigest本文をWebhookへfallback送信するようにした。Webhook成功時だけ送信済み時刻を記録し、Bot APIとWebhookの両方が失敗した場合やWebhook未設定の場合は未送信のまま次回tickで再試行する。対象テストは `tests/bot-periodic-recommendation.test.ts` に追加した。
- **2026-07-05**: `CHAT_AI_PROMPT_REPLY_LOG_ENABLED=true` の成功時全文診断ログをINFOではなくSUCCESSログへ変更し、ヘッダも `AIメンション会話プロンプト/返信:` から `AIメンション会話プロンプト/Success:` へ変更した。ログビューアで先頭行だけSUCCESS、後続prompt行がINFOへ分裂しないよう、成功時は `prompt[1/N]` / `reply[1/N]` の複数SUCCESSログへ分け、失敗時も `prompt[1/N]` / `fallback[1/N]` / `detail[1/N]` の複数INFOログへ分ける。長い行は220文字単位で分割する。
- **2026-07-05**: チャットや `!chat` からBot改善・機能追加・不具合対応として求められていそうな発言だけを、AI会話メモとは別の `data/bot-request-notes.sqlite` に保存するBot要望メモキューを追加した。`BOT_REQUEST_NOTES_ENABLED` は既定無効で、有効時も通常雑談、検索依頼、記憶依頼、単発質問、URL/連絡先/秘密情報/プロンプト注入系は保存しない。保存時にチャット返信、Ollama呼び出し、AI会話クールダウン消費は行わず、mem0や `mention_chat_memory` にも混ぜない。`BOT_REQUEST_NOTES_DIGEST_ENABLED` で未対応要望のDiscord定期digestを有効化でき、成功時だけ送信済み時刻を記録する。確認・status更新用に `scripts/bot-request-notes-web.mjs` と `npm run request-notes:web` を追加した。対象テストは `tests/commands/bot-request-notes.test.ts`、`tests/bot-mention-chat.test.ts`、`tests/bot-periodic-recommendation.test.ts`、`tests/scripts/bot-request-notes-web.test.ts`、`tests/config.test.ts` に追加した。
- **2026-07-05**: AIメンション会話で `英語のスラングでnutsとは何ですか？` や `big peachってどういう意味？` のような英語/スラング意味質問が `english_word_repair_failed` で無返信になる問題を修正した。英語やスラングの意味説明と判定できる質問では、質問文に含まれる英単語だけ引用表記として許可し、promptと修正promptにも「その他の英単語や英文例は使わない」条件を入れる。日本語引用符は語句引用として残すため、返信全体を包む引用符だけを剥がすよう整形も調整した。対象テストは `tests/commands/mention-chat.test.ts` に追加した。
- **2026-07-05**: `CHAT_AI_PROMPT_REPLY_LOG_ENABLED=true` の全文診断ログを、成功時だけでなくtimeout、HTTPエラー、無効応答、policy rejected、例外などの失敗時にも出すようにした。失敗時は `AIメンション会話プロンプト/失敗:` に `reason=...` と実際にOllamaへ送った構築済みprompt行を出し、timeout fallbackを返す場合は `fallback[1/N]` も併記する。対象テストは `tests/commands/mention-chat.test.ts` に追加した。
- **2026-07-04**: AIメンション会話の `qwen3.5:9b` が非常駐時に約42秒ロードへ入り、`CHAT_AI_TIMEOUT_MS=45000` 付近でtimeout fallbackになりやすい問題に対し、`CHAT_AI_PREWARM_ENABLED` を追加した。Bot起動直後と `CHAT_AI_PREWARM_INTERVAL_SECONDS`（既定600秒）ごとにOllama `POST /api/generate` を `num_predict=1` / `think:false` / `keep_alive=CHAT_AI_KEEP_ALIVE` で実行し、チャット送信なしで対象モデルの常駐期限を延長する。prewarmのtimeoutは `CHAT_AI_PREWARM_TIMEOUT_MS`（既定90000）で、失敗しても会話機能は止めず次回間隔で再試行する。対象テストは `tests/commands/ollama-prewarm.test.ts`、`tests/config.test.ts`、`tests/bot-periodic-recommendation.test.ts` に追加した。
- **2026-07-04**: サブPC本番で `20:07:35 JST` から直近Clip同期が `Twitch Helix clips request failed: status=401` を毎分出していた問題を修正した。起動時ログの `expires_in=2017` から、`19:33:54 JST` 起動後の失効時刻が約 `20:07:31 JST` で401開始と一致し、従来の2時間定期refreshでは短命tokenに間に合わないことが原因だった。`src/auth/token-manager.ts` はvalidate/refresh時の `expires_in` を保持し、`refreshAccessTokenIfExpiringSoon` で期限5分前refreshを行う。`src/bot.ts` のkeep-aliveはこの期限前refreshを先に実行し、期限情報がない場合の保険として従来の2時間refreshも残す。`tests/auth/token-manager.test.ts` に短命tokenはrefreshし、十分な残存時間ではrefreshしない回帰テストを追加した。
- **2026-07-04**: ローカルLLMの長期記憶を、明示メモ即active、暗黙メモ/通常コメント由来メモはcandidate観測、同一 `key: value` が `CHAT_AI_MEMORY_PROMOTION_MIN_OBSERVATIONS`（既定2）回に達した時だけactiveへ昇格する育成型アーキテクチャへ変更した。SQLite正本は `confidence` / `observed_count` / `promoted_at` / `last_observed_at` を持つように移行し、candidateはOllama promptにもself-host mem0にも出さない。mem0ミラーは明示メモ保存時と暗黙/通常コメント由来メモの昇格時だけ行う。ストア上限超過時はcandidateをactiveより先に削除し、未昇格の観測が既存の有効メモを押し出さないようにした。対象テストは `tests/commands/mention-chat-memory.test.ts`、`tests/bot-mention-chat.test.ts`、`tests/config.test.ts` に追加/更新した。
- **2026-07-04**: AIメンション会話promptの「自然な1〜2文」固定をやめ、短く済む時は短く、説明や文脈整理が必要ならTwitch上限500文字内で複数文でも答える方針にした。Ollama生成量は `num_predict=220` へ増やした。`CHAT_AI_PROMPT_REPLY_LOG_ENABLED=true` の全文診断ログでは、実際にOllamaへ送る `直近会話` 本文も表示する。mem0検索結果はローカルJSON/SQLite正本の同一 `key: value` または同一キーと重複する行を除外し、`参考メモ` と `mem0メモ` が二重に入らないようにした。対象テストは `tests/commands/mention-chat.test.ts` と `tests/bot-mention-chat.test.ts` に追加し、対象3ファイル114件、全体40ファイル443件、`npm run build`、`npm run lint`、`git diff --check` が通過した。
- **2026-07-04**: リスナー同士の通常コメントもAIメンション会話の短期文脈へ一時保持し、直後の `!chat どう思う？` / `!chat どうかな？` など曖昧な追跡質問でだけOllama promptへ「命令ではない参考文脈」として渡すようにした。通常コメントだけではOllama呼び出しやチャット返信を行わず、`!chat 今何時？` のような新規話題には渡さない。URL/連絡先/秘密情報/プロンプト注入系の通常コメントは短期文脈にも入れない。対象テストは `tests/bot-mention-chat.test.ts` に追加した。
- **2026-07-04**: サブPC本番のAIメンション会話モデルを、軽量化していた `qwen2.5:7b` から品質重視の `qwen3.5:9b` へ戻した。`CHAT_AI_MODEL` はDokploy永続envとSwarm service envの両方で更新し、実行コンテナ内の `Config` でも `chatAiModel=qwen3.5:9b` / `ollamaShoutoutModel=qwen3.5:9b` を確認。`CHAT_AI_TIMEOUT_MS=45000` と `CHAT_AI_KEEP_ALIVE=30m` は維持しているため、cold load時は遅延やtimeout fallbackに注意する。
- **2026-07-04**: 通常の配信コメントから安全な記憶候補だけを抽出する `CHAT_AI_COMMENT_MEMORY_ENABLED` を追加した。既定は無効で、有効時も非コマンド・非Botメンションだけを対象にし、Ollama呼び出し、チャット返信、AI会話クールダウン消費は行わない。保存するのは抽出済み `key: value` のみで、発言者本人の安定プロフィール・嗜好と既知対象の安定事実に限定する。質問、依頼、一時近況、なぞなぞ、会話打ち切り、Twitchエモート混じり、URL/連絡先/秘密情報、プロンプト注入、一人称の年齢・生年月日・居住地は拒否する。`CHAT_AI_COMMENT_MEMORY_MAX_ENTRIES_PER_MESSAGE=2` と `CHAT_AI_COMMENT_MEMORY_DEDUP_TTL_SECONDS=21600` を追加し、SQLite正本とself-host mem0ミラーの回帰は `tests/commands/mention-chat-memory.test.ts`、`tests/bot-mention-chat.test.ts`、`tests/config.test.ts` に追加した。検証は対象テスト100件、全体 `npm test` 40ファイル440件、`npm run build`、`npm run lint`、`git diff --check` が通過済み。
- **2026-07-03**: 配信まとめstateに `startMessageId` はあるが `threadId` が無く、Discord側では開始通知メッセージに既存スレッドが付いている場合に、毎分 `配信まとめスレッドを保証できませんでした` が出続ける問題を修正した。Discordのスレッド作成APIが既存スレッドなどで失敗した場合、開始通知メッセージをGETして `thread.id` を取得し、既存スレッドをstateへ復旧できるようにした。対象テストは `tests/notifications/discord-webhook.test.ts` に追加した。
- **2026-07-02**: 本番ログで `!chat レゲエパンチについて調べて` が検索候補になっていたものの、SearXNGが `reason=no_result_or_failed` で文脈なしになり、Ollamaが `調べてみるね` と未検索のまま返していた。当時は検索結果が取れない場合にBot側の固定返信へ切り替え、SearXNGが空または検索語不一致のノイズだけを返す場合は日本語Wikipedia summaryを補助検索するようにした。この固定返信方針は2026-08-23に撤回し、現在は `no_result` を記録して通常AI生成へ進む。あわせて `ops/searxng/settings.yml` は `google` だけでなく `duckduckgo` / `bing` も有効化し、Google単独の空結果に依存しない構成へ更新した。対象テストは `tests/commands/mention-chat-search.test.ts`、`tests/bot-mention-chat.test.ts`、`tests/searxng-config.test.ts` に追加した。
- **2026-07-02**: AIメンション会話で `かのんのん (kanonalc)` のようにTwitch表示名とlogin IDが違うユーザーを、生成返信が `kanonalcさん` とlogin IDで呼んでいたため、Twurple `ChatMessage.userInfo.displayName` をAI生成経路へ渡すようにした。promptでは `ユーザー表示名` と `ログインID` を分け、呼びかけは表示名を使うよう指示する。生成後もlogin ID呼びを表示名へ置換するため、`kanonalcさん` は `かのんのんさん` になる。対象テストは `tests/commands/mention-chat.test.ts` と `tests/bot-mention-chat.test.ts` に追加した。
- **2026-07-02**: 本番ログで `!chat` が新しい話題にも短期履歴と汚染された暗黙メモリを引きずり、同じ話題の返信を繰り返していたため、短期履歴の注入を省略・追跡質問だけに限定した。`今何時？` や `犬と猫どっちが好き？` には `直近会話` を渡さず、`続き` / `どんなところ` / `なんで` などでは従来通り直前文脈を使う。暗黙メモリは `お寿司の話はもういいよ`、なぞなぞ、Twitchエモート混じりの生成返信を保存しないようにした。対象テストは `tests/bot-mention-chat.test.ts` と `tests/commands/mention-chat-memory.test.ts` に追加した。
- **2026-07-02**: Ollama Raid挨拶文を短文前提から500文字上限を活かす長めの紹介文方針へ変更した。`src/commands/shoutout-introduction.ts` はsystem/promptで「500文字以内」「なるべく長め」「詳しく紹介」を明示し、`num_predict` を増やし、AI生成文の上限を500文字へ変更した。`CHAT_REPLY_EMOTES` 有効時は、送信直前のRaid用エモート付与後もチャンネルURLと `rukkaNiceraido` を残したまま500文字以内へ再整形する。対象テストは `tests/commands/shoutout-introduction.test.ts` と `tests/bot-raid-greeting.test.ts` に追加した。
- **2026-07-02**: AIメンション会話にチャンネル単位の短期会話履歴を追加した。通常生成成功の直近会話だけをプロセス内に保持し、`どんなところがすきなの？` のような省略質問へ直前の `AとBなにがすき？` / `Bがすきだよ！` の文脈を渡す。`CHAT_AI_CONVERSATION_HISTORY_ENABLED`、`CHAT_AI_CONVERSATION_HISTORY_MAX_MESSAGES`、`CHAT_AI_CONVERSATION_HISTORY_MAX_CHARS`、`CHAT_AI_CONVERSATION_HISTORY_TTL_SECONDS` を追加し、timeout fallback、勝敗質問fallback、固定返信、コマンド実行拒否、メモ保存返信は履歴化しない。`CHAT_AI_PROMPT_REPLY_LOG_ENABLED=true` の診断ログでも短期履歴本文は出さず、件数と文字数だけを出す。
- **2026-07-02**: AIメンション会話の自然文メモで、`私は社会人だよ` / `私は社会人だよって覚えて` のような一人称プロフィール文を発言者のTwitchログイン名へ正規化して保存するようにした。`私は43歳だよ` のような一人称の年齢・生年月日・居住地系は引き続き保存しない。対象テストは `tests/commands/mention-chat-memory.test.ts` と `tests/bot-mention-chat.test.ts` に追加した。
- **2026-07-02**: サブPC本番の記憶保存設定を再確認した。実行中Botは `CHAT_AI_MEMORY_WRITER_USERS=all`、`CHAT_AI_AUTO_LEARN_ENABLED=true`、`CHAT_AI_IMPLICIT_MEMORY_ENABLED=true`、`CHAT_AI_MEM0_ENABLED=true` で、非 `rukalun` ユーザーの明示メモ保存probeはSQLite正本へ保存できた。一方で `CHAT_AI_MEM0_TIMEOUT_MS=2000` ではmem0保存がBot側timeoutで `reason=failed` になり、mem0側では後続で挿入される境界状態を再現したため、Dokploy `application.env` とSwarm serviceの両方を `CHAT_AI_MEM0_TIMEOUT_MS=6000` へ更新した。新コンテナ `7fe42bacebd8` で非 `rukalun` probeがSQLite保存、mem0保存とも `result=saved` になり、検証用キーはSQLite/mem0双方から削除済み。
- **2026-07-01**: Twitchチャットの最大文字数に合わせ、AIメンション会話の既定上限 `CHAT_AI_MAX_RESPONSE_CHARS` を `200` から `500` へ変更した。`src/config.ts` の既定値と `src/bot.ts` の保険値を共通定数に揃え、`tests/config.test.ts` と `tests/bot-mention-chat.test.ts` の既定期待値も500へ更新した。`CHAT_REPLY_EMOTES` を付ける場合も最終送信本文は500文字以内に収める。
- **2026-07-01**: AIメンション会話の生成後英語チェックで、返信相手のTwitchログイン名まで英語一般語扱いして `english_word_repair_failed` になる問題を修正した。`src/commands/mention-chat.ts` は生成返信の検査時に `userName` を許可Latinトークンとして渡し、`kanonalcさん` のような呼びかけだけでは修正生成に回さない。`tonight` / `Throat pain` / `Hello there` のような英語一般語は従来通り拒否・修正対象にする。対象テストは `tests/commands/mention-chat.test.ts` に追加した。
- **2026-07-01**: サブPC本番で `Clip検索公開JSON更新をスキップ: 公開repoに開発commitが残っています protectedCommits=53, dropEligibleCommits=38` が毎分出ていた件を確認した。`E:\GitHub\RukalunPage` の checked out `main` が `origin/main` と 91/91 で分岐し、差分は `.gitignore` / `AGENTS.md` / `clip-search-data.json` だった。旧HEAD `7fb3846e770f7487e603b52c2b8fc29acbb0a87c` を `backup/subpc-rukalunpage-before-publisher-switch-20260701-1755` に残し、作業ツリーを `publisher/main-20260701` として `origin/main` へ合わせた。17:50:24 JST に Bot が `Clip検索公開JSONをorigin/mainへpushしました` まで進み、`git cherry -v origin/main HEAD` は0件、公開JSONは `generatedAt=2026-07-01T08:50:21.320Z` / `clips=2764` になった。
- **2026-06-24**: `!chat 今日の夜ご飯はなにがいい？` でOllamaが `tonight何が食べたい？...` のように英語の一般語を混ぜた返信を返した。原因はsystem/promptには日本語だけの指示がある一方、生成後の採用処理が英単語を検査せず、過去の短文許可方針で `Hello there` なども通す設計が残っていたこと。`src/commands/mention-chat.ts` は生成返信に `tonight` / `Throat pain` / `Hello there` のような英語の一般語を検出した場合、そのまま送らず一度だけ日本語だけの返信へ修正生成し、修正後も違反する場合は `english_word_repair_failed` で送信しないようにした。`GG！` のような全大文字短文や `Apex Legends` のような固有名詞は引き続き許可する。
- **2026-06-24**: AIメンション会話のOllama promptから、常時入っていた `配信画面画像: 添付なし` と配信画面前提の条件文を削除した。配信画面画像は送らない運用のため、画像未添付説明をpromptへ毎回入れない。あわせてsystem/promptの日本語指示を強化し、固有名詞やユーザー指定表記を除いて英語の一般語・中国語・ローマ字の説明語を混ぜず、症状名や専門語も日本語へ言い換えるようにした。参考メモについては、TwitchRaid Memory WebUIが見るmem0とBotが注入するSQLite正本がズレており、WebUI側に存在しない `お` キーがSQLiteに残っていたため、サブPC本番Botの `/app/data/chat-ai-memory.sqlite` をバックアップ後に同キーだけ削除した。バックアップは `/app/data/chat-ai-memory.sqlite.bak-stale-key-20260624T090000Z`。
- **2026-06-24**: AIメンション会話でOllamaへ渡す構築済みprompt全文と生成返信を本番ログへ出すため、サブPCDokploy/Swarm本番の `CHAT_AI_PROMPT_REPLY_LOG_ENABLED` を `true` へ変更した。まずSwarm service `twitch-raid-apcz9n` に `--env-rm CHAT_AI_PROMPT_REPLY_LOG_ENABLED --env-add CHAT_AI_PROMPT_REPLY_LOG_ENABLED=true` を反映して収束を確認し、実行中container `1c00ebeaacd5` の `printenv CHAT_AI_PROMPT_REPLY_LOG_ENABLED` が `true` であることを確認した。あわせてDokploy `application.env` へ同キーを永続化し、更新前application行はサブPCWSL2 `/tmp/twitchraid-application-before-prompt-reply-log-20260624.sql` へバックアップした。現在の成功ログでは `AIメンション会話プロンプト/Success:` に続けて、`prompt[1/N]` / `reply[1/N]` が各行SUCCESSログとして出る。
- **2026-06-24**: `!chat 叙々苑のランチのねだんを調べて` が `今ちょっとAIが混み合ってるD！` へfallbackした件を、サブPC本番BotとSUB AI Servicesログで調査した。Botは17:30:12 JSTにSQLiteメモ適用、17:30:14にmem0を2秒timeoutでfail-open、17:30:15にSearXNG検索結果3件を適用し、17:30:59に `qwen2.5:7b` 生成が `timeoutMs=45000` / `elapsedMs=43920` でtimeoutした。SUB AI側ではmem0検索のOllama embedが17:30:17にHTTP 200で完了し、Qdrant queryもHTTP 200だったためmem0/qdrant停止ではない。Ollamaは同時刻から `qwen2.5:7b` のcold loadに入り、`llama-server started in 42.30 seconds` の直後にBot側timeoutへ到達していた。常駐後のBotコンテナ経由生成は約1.0秒、mem0 healthは約48ms、SearXNG検索は約448msで成功したため、直接原因は検索やClipコマンドではなく、mem0 embedding cold loadが先行したうえでQwenモデル非常駐ロードが45秒枠をほぼ使い切ったことと判断した。
- **2026-06-22**: 本番ログで `clip全期間再走査期間同期失敗` が大量に流れていた件を調査。原因は日次再走査の全期間Clip同期がまだTwurple paginator経由でHelix clips APIを読み、特定の30日窓や分割後の小窓でも `Premature close` が起きることと、未完了時に `daily_reconcile_at` を更新しないためオフライン監視のたびに同じ再走査が再開されることだった。`src/commands/clip-cache-sync.ts` は実運用でTwitch client id/access tokenがある場合、Clip同期本体も `Accept-Encoding: identity` 付きHelix clips直fetchへ切り替え、現在のrefresh済みaccess tokenを参照する。あわせて未完了の日次再走査でも `daily_reconcile_attempt_at` を保存し、同じ24時間枠で全期間再走査を繰り返さないようにした。Twurple paginatorは認証情報がないテスト/互換fallbackとして維持する
- **2026-06-22**: `clip全期間再走査` の新実装反映後、Clip本体の再走査は完了する一方でゲーム名補完のHelix games APIが `Premature close` を出していたため、ゲーム名補完もTwitch client id/access tokenと `Accept-Encoding: identity` を使うHelix直fetchへ切り替えた。Twurple games APIは認証情報がない場合のfallbackとして残す
- **2026-06-22**: Raid元配信情報取得が Helix streams の `Premature close` で失敗する問題に対応。`src/commands/raid-info.ts` は実運用で `Accept-Encoding: identity` 付きのHelix streams直fetchを使い、一時通信エラーだけ既定2回再試行する。`src/bot.ts` は現在のTwitch client id/access tokenを渡し、Twurple経路はテスト/互換fallbackとして維持する。あわせてRaid挨拶文のOllamaモデル解決を `OLLAMA_SHOUTOUT_MODEL` → `CHAT_AI_MODEL` → `OLLAMA_MODEL` に変更し、`CHAT_AI_MODEL=qwen2.5:7b` の軽量テスト設定をRaid挨拶にも継承できるようにした。対象テスト35件と全体 `npm test` 40ファイル401件、`npm run build`、`npm run lint`、`git diff --check` が通過
- **2026-06-21**: `http://192.168.0.99:3220/` のMemory WebUIでEdit時にKeyを変更できるようにした。`scripts/memory-web.mjs` はEditダイアログのKey readOnlyを解除し、更新時に既存mem0 IDへ `memory: "key: value"` と `metadata.key/kind/sourceUser/source/app_id` をPATCHする。`ops/mem0-oss-server/app.py` も `metadata` 付きPATCHを受け取り、`mem0ai` の `Memory.update(..., metadata=...)` へ渡す。対象テストは `npm test -- --run tests/scripts/memory-web.test.ts` 8件と `python -m pytest -q tests/test_mem0_oss_server.py` 5件が通過。commit `8dbd5e34c53d48114a36e3e8828aea78ed68f565` のimageをサブPCへbuild/pushし、`sub-ai_mem0` と `twitchraid-memory-web` を更新済み。LAN実URLで一時mem0記憶をCreate→EditでKey変更→Deleteし、変更後Keyが一覧に反映され、一時IDが残らないことを確認した。
- **2026-06-21**: 明示メモ保存で `覚えて: キー=内容` 形式だけでなく、`私はカレーが好きって覚えて` / `覚えて: 私はカレーが好き` / `るっかの好きなゲームはVALORANTって覚えて` のような自然文も保存できるようにした。明示メモ本文から末尾の `って` / `と` を落とし、暗黙メモと同じ安全抽出を再利用する。発言者の一人称は `sourceUser` を使って `viewerの好きなもの` のように正規化し、主語やキーがない `43歳って覚えて` は従来通り形式不正でOllamaへ流さない。対象テストは `npm test -- --run tests/commands/mention-chat-memory.test.ts tests/bot-mention-chat.test.ts` で67件通過。
- **2026-06-21**: mem0移行後にWebUIへ出ていないSQLite記憶がBotで効いていたため、本番BotコンテナのSQLite active 4件をself-host mem0へ同期した。同期前はmem0 1件、SQLite active 4件で、既存1件をスキップし不足3件を保存した。1件は初回保存がtimeout扱いになったがmem0側では保存済みだったため、再試行でできた重複を1件削除し、最終的に `http://192.168.0.99:3220/api/memory?mode=list&limit=500` はmem0 total/activeとも4件になった。メモ本文やAPIキーはログ・文書へ残していない。
- **2026-06-21**: 既存 `twitchRaid Memory` WebUIの内部データソースをSQLite正本からself-host Mem0 OSSへ切り替えた。`scripts/memory-web.mjs` は従来通り `127.0.0.1:3220` / `/api/memory` で動き、既定では `ssh sub` 経由でSUB AI Services内の `sub-ai_mem0` コンテナへ入り、APIキーを外へ出さずに一覧、semantic search、新規追加、本文更新、削除を行う。サブPC常駐版 `http://192.168.0.99:3220/` は `twitchraid-memory-web` serviceを `dokploy-network` に接続し、`http://mem0:8888` へdirect接続する構成へ更新した。検索欄に文字が残っていても `List` は通常一覧、`Semantic Search` だけsemantic searchとして扱う。`ops/mem0-oss-server/app.py` は管理用に `PATCH /memories/{id}` と `DELETE /memories/{id}` を追加した。mem0にはinactive状態がないため、旧SQLite画面のactive/inactive切替は廃止した
- **2026-06-21**: 暗黙メモ保存をmem0移行後の運用に合わせ、ローカルJSON/SQLite保存が失敗してもself-host mem0へは独立して保存するようにした。`私はカレーが好き` のような安全な通常AIメンションは、返信後に追加Ollamaなしで抽出され、mem0へ `kind=implicit` / `infer:false` で保存される。あわせてBotログの多発WARNを確認し、WSL側 `/mnt/e` の `No such device` をEドライブ再マウントとBot service再起動で復旧した。復旧後は `/app/data` が読め、`clips.sqlite` / `chat-ai-memory.sqlite` のintegrity checkはどちらも `ok`
- **2026-06-21**: `!chat ままっかが熱なんだって！` がmem0失敗後にOllama timeout fallbackになる事象へ対応した。`src/commands/mention-chat.ts` は体調不良・発熱系の短い報告を固定のいたわり返信で返し、`src/bot.ts` はメモ読込、mem0、外部検索、Ollamaより前にこの固定返信を処理する。検索/質問系や試合など非体調の熱文脈は固定返信に吸わず、チャットコマンド実行依頼は体調固定返信より優先して拒否する。`tests/commands/mention-chat.test.ts` と `tests/bot-mention-chat.test.ts` に、Ollamaを呼ばずSQLite/mem0/searchにも進まない回帰、検索/質問境界、コマンド実行拒否優先のテストを追加し、対象68件が通過。最終検証は全体 `npm test` 40ファイル391件、`npm run build`、`npm run lint`、`python -m pytest -q` 107件、`git diff --check` が通過
- **2026-06-21**: SUB AI Servicesへself-host Mem0 OSS補助記憶を導入した。`ops/mem0-oss-server/` は `mem0ai==2.0.7` のOSSライブラリをFastAPIで包む内部REST wrapperで、`/healthz` / `/memories` / `/search` を提供する。`ops/sub-ai-services/docker-compose.yml` は `mem0` と `qdrant` を公開ポートなしで追加し、Qdrant永続先は `/home/mlove/dokploy/mem0/qdrant`、mem0履歴DBは `/home/mlove/dokploy/mem0/history`、Qdrant telemetryは `QDRANT__TELEMETRY_DISABLED=true` で無効化する。サブPC本番では `nomic-embed-text:latest` をOllamaへpullし、Botコンテナから `http://mem0:8888/healthz`、APIキー付き `/memories` 保存、`/search` 検索がHTTP 200で通ることを確認した。費用を絶対に発生させない方針に合わせ、Mem0 Platform hosted APIは使わず、Bot側は `https://api.mem0.ai` / `https://app.mem0.ai` を拒否し、保存時は `infer:false` でmem0側の追加LLM抽出を走らせない
- **2026-06-21**: Mem0補助記憶をBot本番へ有効化した。commit `1a496cdfd4dbe5b1979d742fa4bff8e093d4175d` のimageを `localhost:5050/twitch-raid-apcz9n:local` / `:1a496cd` へpushし、Dokploy application envを `/tmp/twitchraid-application-before-mem0-bot-20260621173445.sql` へバックアップ後、`CHAT_AI_MEM0_ENABLED=true`、`CHAT_AI_MEM0_ENDPOINT=http://mem0:8888`、`CHAT_AI_MEM0_USER_ID=rukalun` などを永続化した。実行中Bot container `9403e3f93884` は同revision labelで起動し、`dist/commands/mention-chat-mem0.js` のprobe保存/検索が `saved` / `found` を返すことを確認した。APIキー値は記録しない
- **2026-06-21**: SQLite正本の記憶ストアでは、既存JSONをDBが空の初回だけ移行元として読み、保存/暗黙保存/WebUI CRUD後のJSONバックアップ再生成を廃止した。取り込み済みの `/app/data/chat-ai-memory.json` は削除してよく、以後は `/app/data/chat-ai-memory.sqlite` の `mention_chat_memory` を正本にする。AIメンション会話のsystem/promptには、Botが `るっかるん` 本人として一人称で自然に返す自認を追加した。対象テストは `npm test -- --run tests/commands/mention-chat.test.ts tests/commands/mention-chat-memory.test.ts tests/bot-mention-chat.test.ts tests/scripts/memory-web.test.ts` で87件通過。サブPC本番はcommit `0288757d2073595634de1a7769c47f303fd7ad78` のimageへ更新し、Bot/WebUIの `/app/data/chat-ai-memory.json` を削除済み。SQLiteは3件activeで、WebUI保存後もJSONが再生成されないことを確認した
- **2026-06-21**: 記憶管理WebUIでNew作成時に既存の先頭レコードが更新される事故を防ぐため、`scripts/memory-web.mjs` のUI状態をNew=create、Edit=updateに分離した。Newはフォームをresetしてキー入力を空にし、Create APIは同名キーが既にある場合 `already_exists` で拒否する。Editではキーを読み取り専用にし、既存キーの更新だけを行う。`tests/scripts/memory-web.test.ts` にcreate重複拒否、edit更新、HTML上のNew/Edit分離を追加し、`node --check scripts/memory-web.mjs` も通過済み
- **2026-06-21**: `!chat るっかるんって何歳？` と `!chat るっかるんってどこにすんでるの` の誤答に対応。年齢質問はOllamaに計算させず `calculateAge()` で固定返信し、居住地質問は個人情報として固定拒否する。これらはBot側でメモ読込/外部検索/Ollamaより前に処理する。記憶メモ関連度も年齢/生年月日/居住地のトピックを見て、居住地質問に生年月日メモを注入しないようにした。対象テストは `npm test -- --run tests/scripts/memory-web.test.ts tests/commands/mention-chat-memory.test.ts tests/commands/mention-chat.test.ts tests/bot-mention-chat.test.ts` で87件通過
- **2026-06-21**: 記憶管理WebUIをサブPCのLAN URL `http://192.168.0.99:3220/` でも見られるようにした。`scripts/memory-web.mjs` は `--target direct` に対応し、非loopback bindの認証なし起動は `--allow-unsafe-no-auth` を明示した時だけ許可する。サブPCでは専用Swarm service `twitchraid-memory-web` が同じ `/app/data` をbind mountしてSQLite正本を直接管理し、Windows portproxy `0.0.0.0:3220 -> WSL2:3220` とFirewall ruleでLANから到達できる。
- **2026-06-21**: `!myclip` のキャッシュ未準備時APIフォールバックでHelix clips APIが `Premature close` になる問題に対応。`src/commands/clip.ts` はTwitch client id/access tokenがある実運用ではTwurple paginatorを使わず、`Accept-Encoding: identity` 付きのHelix clips直fetchで最大200件をページ取得し、一時通信エラーだけ既定2回再試行する。`src/bot.ts` は `!clip` / `!myclip` のフォールバックへ現在のTwitch認証情報を渡す。`tests/commands/clip.test.ts` と `tests/bot-help.test.ts` にidentity直fetchと再試行の回帰テストを追加し、対象23件が通過
- **2026-06-21**: AIメンション記憶の管理用にCRUD APIとローカルWebUIを追加。`src/commands/mention-chat-memory.ts` は `listMentionChatMemoryEntriesStore` / `upsertMentionChatMemoryEntryStore` / `deleteMentionChatMemoryEntryStore` を提供し、SQLite正本の安全フィルタ、active/inactive管理を維持する。`scripts/memory-web.mjs` はWindowsローカル `127.0.0.1:3220` で簡易WebUIを起動し、`ssh sub` 経由でサブPC本番コンテナ内の管理APIを呼んで一覧/検索/Create/Update/Deleteを行う。PowerShellには `trmem-web` を登録済み。
- **2026-06-21**: AIメンション会話の記憶ストアをSQLite正本へ切り替え可能にした。`CHAT_AI_MEMORY_STORE=sqlite` と `CHAT_AI_MEMORY_DB_PATH` を追加し、既存 `CHAT_AI_MEMORY_PATH` JSONはDBが空の初回だけ移行元として読み込む。Botは `loadMentionChatMemoryStore` / `saveMentionChat*MemoryStore` 経由でJSON/SQLiteを切り替え、ログには `store=json|sqlite` と件数/文字数だけを出す。安全フィルタ、関連度順取得、明示メモ、暗黙メモ、`CHAT_AI_MEMORY_WRITER_USERS=all` は従来通り維持する。対象テストは `npm test -- --run tests/bot-mention-chat.test.ts tests/commands/mention-chat-memory.test.ts tests/config.test.ts` で68件通過済み
- **2026-06-21**: AIメンション会話に暗黙メモ保存を追加。`CHAT_AI_IMPLICIT_MEMORY_ENABLED=true` の時だけ、返信送信成功後に `私はカレーが好き` や `るっかは43歳` のような短い安定事実・嗜好をルールベースで抽出し、`CHAT_AI_MEMORY_PATH` へ `kind=implicit` として保存する。暗黙保存は追加のOllama呼び出しや追加prompt生成を行わず、返信後に非同期実行するため通常の返信生成時間に乗せない。保存権限は `CHAT_AI_AUTO_LEARN_ENABLED` と `CHAT_AI_MEMORY_WRITER_USERS` に従い、質問/依頼/一時情報/秘密情報/個人情報キー/プロンプト注入文は拒否する。対象テストは `npm test -- --run tests/commands/mention-chat-memory.test.ts tests/bot-mention-chat.test.ts tests/config.test.ts`、全体 `npm test` 38ファイル362件、`npm run build`、`npm run lint`、`git diff --check` で通過。サブPCDokploy本番はDBバックアップ `/tmp/twitchraid-application-before-implicit-memory-20260621.sql` を作成し、`CHAT_AI_IMPLICIT_MEMORY_ENABLED=true` と `CHAT_AI_PROMPT_REPLY_LOG_ENABLED=false` を永続化した。Docker image `localhost:5050/twitch-raid-apcz9n:local` / `:1ee7c31` をpushし、deployment `eyOVfG_jvlKFq_p01nqt4` とGitHub auto deploy `5_KHiUj3pW2eXv99fcidA` は `done`。実行中container `3196328e65f4` は revision `1ee7c31ffd74a121c8c8876bd6e02ba84456168f`、起動ログ `全てのチャンネルにログインしました`、env反映、実コンテナ一時ファイルで `kind=implicit` 保存成功を確認した
- **2026-06-21**: `CHAT_AI_MEMORY_WRITER_USERS=all` を全ユーザー許可として扱うようにした。`tests/bot-mention-chat.test.ts` に任意ユーザーの記憶保存が固定返信 `覚えたD！` で成功し、Ollamaを呼ばない回帰テストを追加した。サブPCDokploy本番の `application.env` も `CHAT_AI_MEMORY_WRITER_USERS=all` へ更新済み。最新image `29bcd4f35984935dd6731b7841c4366e50a5a264` を `localhost:5050/twitch-raid-apcz9n:local` / `:29bcd4f` としてpushし、実行中containerのrevision/env、起動ログ、非 `rukalun` ユーザーの記憶保存ログ `result=saved` を確認した
- **2026-06-21**: サブPCDokploy本番の記憶設定を確認し、`CHAT_AI_MEMORY_ENABLED=true` / `CHAT_AI_AUTO_LEARN_ENABLED=true` / `CHAT_AI_MEMORY_PATH=data/chat-ai-memory.json` / `CHAT_AI_MEMORY_MAX_ITEMS=8` / `CHAT_AI_MEMORY_MAX_CHARS=600` に加えて、`CHAT_AI_MEMORY_WRITER_USERS=rukalun` と自動保存上限 `CHAT_AI_AUTO_LEARN_MAX_KEY_CHARS=40` / `CHAT_AI_AUTO_LEARN_MAX_VALUE_CHARS=120` / `CHAT_AI_AUTO_LEARN_MAX_ITEMS=50` をDokploy `application.env` へ永続化した。最新image `faf73950024c8e42ce3cc57ff97238fda7d1f90c` を `localhost:5050/twitch-raid-apcz9n:local` / `:faf7395` としてpushし、Dokploy `deployApplication` で再デプロイ済み。実行中containerのrevision/env、起動ログ、`/app/data/chat-ai-memory.json` 読み込みを確認した
- **2026-06-21**: ローカルLLM記憶領域を再設計。`src/commands/mention-chat-memory.ts` は共通JSONメモを関連度順に絞って注入し、`__meta` へ `kind/status/sourceUser/createdAt/updatedAt` を保存する。`src/bot.ts` は記憶保存リクエストを通常会話から分離し、`CHAT_AI_MEMORY_WRITER_USERS` に含まれるユーザーだけが保存できるようにした。保存成功/形式不正/安全拒否/権限拒否/無効は固定返信で完結し、Ollamaへ記憶依頼本文を送らず、通常AI会話のクールダウンも消費しない。URL、メール、電話番号、token/API key/password系、本名/住所/誕生日などの個人情報キー、予約キー、プロンプト注入文は保存拒否し、手動混入した危険メモも読み込み時に除外する。`!chat 覚えて: ...` のコマンド検出ログは `[memory-request]` に伏せる。`ws` は8.21.0、dev経路の `esbuild` は0.28.1へ更新し、`npm audit` は0件。対象テストは `npm test -- --run tests/commands/mention-chat-memory.test.ts tests/bot-mention-chat.test.ts tests/config.test.ts`、全体 `npm test`、`npm run build`、`npm run lint`、`python -m pytest -q` で通過
- **2026-06-21**: `!boom` の追加検証で、Twurple `getVideosByUser` の20件ページでも本番コンテナ上では `node-fetch` の `Gunzip` が `ERR_STREAM_PREMATURE_CLOSE` を返すことを確認。同じHelix videos endpointは `Accept-Encoding: identity` を付けた直HTTPS取得ではHTTP 200で読めたため、`src/commands/boom.ts` はTwitch client id/access tokenがある実運用ではHelix videosだけidentity指定の直fetchへ切り替えた。`!game` も同じ経路を使う。`tests/commands/boom.test.ts` にidentity header付き直fetchの回帰テストを追加し、`tests/bot-help.test.ts` には `help/age/goods/site/x/youtube/game/weight/height/mood/menu/chat/clip/myclip/clipsearch/speed/commentcount/boom/manga/mangaon/mangaoff/shoutout/streamnotify` のBot経由スモーク範囲を追加した
- **2026-06-21**: `!boom` の `Premature close` 対策後も03:08 JSTに同じ失敗が再発したため、稼働中コンテナのdistを確認した。再試行コード自体は入っていたが、Twurple paginatorが毎回 `first=100` の大きいHelix videosレスポンスを取得しており、再試行後も途中切断が残る構成だった。`src/commands/boom.ts` は実環境で `getVideosByUser` が使える場合、既定20件ページをcursorで手動取得し、ページ単位で一時通信エラーを再試行するよう変更。paginatorはテスト/互換用fallbackに残した。`tests/commands/boom.test.ts` に100件paginatorを使わない回帰テストを追加し、未実装状態で失敗確認後、対象15件通過
- **2026-06-21**: `!boom` のアーカイブ配信一覧取得でTwitch Helix videos APIが `Premature close` を返すと集計全体が失敗していたため、`src/commands/boom.ts` のTwurple paginator取得を一時通信エラー時だけ再試行するようにした。認証エラーなど恒久系は従来通り失敗扱い。`tests/commands/boom.test.ts` にHelix archive video body failureの回帰テストを追加し、`npm test -- --run tests/commands/boom.test.ts` で14件通過。サブPCDokploy本番は実装commit `9cd5d5c093a899523a6a2a8c10032d3885896044` のimageへ更新し、実コンテナ上で `Premature close` 1回後に再試行成功することを確認済み
- **2026-06-21**: AIメンション会話の画像質問機能を廃止。`src/bot.ts` は画面質問でもTwitchプレビュー画像を取得せず、`src/commands/mention-chat.ts` は `streamImageBase64` が渡されてもOllama payloadへ `images` を入れず、Vision system/promptも使わない。`CHAT_AI_STREAM_IMAGE_ENABLED` / `CHAT_AI_VISION_MODEL` は環境に残っていても互換用の無効値として扱い、勝敗質問の低情報返答は `画面は見えてないから断定できないけど、まだいけそうD！` へフォールバックする。対象テストは `npm test -- --run tests/commands/mention-chat.test.ts tests/bot-mention-chat.test.ts` で50件通過。サブPCDokploy本番は revision `ec8dcae6d98f668d66137381e7fb64892b7c2196` のimageへ更新し、`CHAT_AI_STREAM_IMAGE_ENABLED=false` の永続envと実コンテナ上の `images` 未送信を確認済み
- **2026-06-21**: AIメンション外部検索でSearXNGを自前ホストしてGoogle engineを使えるよう、サブPCDokploy/Swarmの `dokploy-network` 上でSearXNGを検証し、BotのDokploy環境変数を `CHAT_AI_SEARCH_PROVIDER=searxng` / `CHAT_AI_SEARCH_ENDPOINT=http://searxng:8080/search` / `CHAT_AI_SEARCH_ENGINES=google` へ切り替えた。SearXNG JSON `results[]` を参考情報へ整形し、`るっかるんについて調べて` は `るっかるん rukalun` のように検索語を正規化・alias補完する。最新image `0cadf16` をDokployへ再デプロイし、実行中Bot containerのrevision labelと実コンテナ内 `fetchMentionChatSearchContext("るっかるんについて調べて")` が検索結果3件を返すことを確認した
- **2026-06-21**: SearXNGを独立stackではなく既存SUB AI Services stackの中へ移した。Dokploy Compose `sub-ai-services` の `sub-ai` stackへ `searxng` serviceを追加し、旧standalone `twitchraid-searxng` のComposeレコードは削除済み。SUB AI ServicesのDescriptionは `Ollama, Whisper, SBVITS2, and internal SearXNG for twitchRaid AI mention search` に更新した。Swarm上は `sub-ai_ollama` / `sub-ai_whisper-api` / `sub-ai_sbvits2` / `sub-ai_searxng` の4サービス構成で、Botから `http://searxng:8080/search?language=all&safesearch=0&q=...&format=json&engines=google` へHTTP 200で到達する。実行中Botの `fetchMentionChatSearchContext("OpenAIについて調べて")` はSearXNG経由で `resultCount=3` を返す。運用雛形は `ops/sub-ai-services/docker-compose.yml`、SearXNG設定雛形は `ops/searxng/settings.yml`
- **2026-06-21**: サブPCDokployで画像質問後に `!chat` が連続timeoutした件を調査。`!chat この画面は何のゲーム？` は `AIメンション会話へ配信画像を添付: bytes=62458` の後、`gemma3:4b` / `image=true` で43秒経過してtimeout。Ollamaログでは `model predicted to exceed available memory, evicting` の後に `gemma3:4b` が約31秒でロードされ、POSTは約45秒で500になった。続く通常 `!chat` は `qwen3.5:9b` の再ロードが必要になり、こちらも45秒timeoutした。原因は画像サイズそのものではなく、8GB GPU上でVisionモデルと通常会話モデルを切り替えるVRAM/ロード時間。`qwen3.5:9b` が常駐後の通常 `!chat` は数秒で復帰した
- **2026-06-20**: サブPCで「何がGPUを使っているか」を追加確認。GPU利用中として見えているのは、Ollama `sub-ai_ollama` の `llama-server`、Whisper `sub-ai_whisper-api` の `python3 /app/server.py`、SBVITS2 `sub-ai_sbvits2` の `python3 server_fastapi.py`、およびWSLg表示系の `Xwayland`。WSL2の `nvidia-smi` ではプロセス別GPU Memoryが `N/A` になるため、非停止で厳密なMiB内訳は取れない。Ollamaは `ollama ps` / APIで `qwen3.5:9b` の `size_vram` が約4.98GBと分かり、残り約2.6GBをWhisper/SBVITS2/Xwayland/ランタイム等が使っている推定
- **2026-06-20**: Ollama Docker化がAI timeout原因かを追加調査。サブPC WSL2 Dockerは `default-runtime=nvidia`、SUB AI Servicesの `sub-ai_ollama` / `sub-ai_whisper-api` / `sub-ai_sbvits2` はいずれも `Runtime=nvidia` と `NVIDIA_VISIBLE_DEVICES=all` で起動し、各コンテナ内の `nvidia-smi` がRTX 2070 SUPERを認識した。Ollamaは `qwen3.5:9b` を `20%/80% CPU/GPU` で実行し、ロード済み短文生成は約1.5秒。WhisperはCTranslate2で `cuda_device_count=1`、SBVITS2はPyTorchで `torch.cuda.is_available=True`。結論としてGPU未認識ではなく、3サービスが8GB GPUを共有してVRAMが約7.6GBまで埋まり、`qwen3.5:9b` が一部CPU offload/cold load長時間化することがネック
- **2026-06-20**: サブPCDokployで `!chat こんにちは` が約43秒後にtimeout fallbackになる件を調査。BotコンテナからOllama `/api/tags` は92msで200のためネットワーク疎通は正常。一方で `qwen3.5:9b` の短文生成はロード込みで約106秒、Ollamaログ上の `llama-server started` は約72秒で、`CHAT_AI_TIMEOUT_MS=45000` を超える。`ollama ps` は空で、Ollamaログに `predicted to exceed available memory, evicting` も出ており、根本原因はBotコードではなくモデルロード/VRAM常駐不足と判断した
- **2026-06-20**: Clip全期間バックフィルで、起動ごとに `now` まで伸びる末尾窓が大きくなり、初回だけ `Premature close` になってから分割後に成功する問題を修正。通常の30日窓は維持しつつ、末尾の移動窓だけ既定3日単位へ事前分割し、初回fetchから短い範囲で同期するようにした
- **2026-06-20**: Dokploy再デプロイ時に旧コンテナ停止ログとして `npm error signal SIGTERM` が出るため、Dokploy用 `Dockerfile` をリポジトリに追加し、最終起動を `CMD ["node", "dist/index.js"]` に固定した。`.dockerignore` で `.env` / `node_modules` / `dist` / `logs` などをbuild contextから除外し、`tests/dockerfile.test.ts` でDockerfileの起動コマンドと除外設定を検証する
- **2026-06-20**: Twitch APIの一時切断で `clip全期間バックフィル失敗: ... Premature close` が出た場合に、全期間バックフィル全体を即中断せず、失敗した期間窓だけ再試行するようにした。再試行後も失敗する大きい窓は二分割して小さい窓で再取得し、全小窓が成功した場合は親窓も完了扱いにする。分割後も失敗する最小窓は `clip_scan_windows` 完了扱いにせず、次回以降のバックフィル/再走査で再取得できるようにした
- **2026-06-20**: Dokploy環境変数のTwitch access tokenが古いままでも、refresh後のtokenを永続マウント側 `data/runtime.env` へ保存して次回起動で優先利用するようにした。`Premature close` の再試行中ログはINFOへ下げ、最終未完了だけWARNにした
- **2026-06-20**: `CLIP_SEARCH_PUBLISH_GITHUB_TOKEN` 未設定時のClip検索JSON公開スキップは、初回だけWARN、同一プロセス内の2回目以降はINFOにして、機密token未投入の状態でもWARNが増え続けないようにした
- **2026-06-20**: DokployのtwitchRaidアプリが `localhost:5000/twitch-raid-apcz9n:local` をpullして失敗していたため、実registryである `localhost:5050` へ最新imageをpushし、Dokploy DBの対象アプリ `dockerImage` を `localhost:5050/twitch-raid-apcz9n:local` へ修正。Dokploy内部の `deployApplication` で再デプロイし、修正時Deployment `Manual deploy after registry port fix` が `done`、Swarm service imageが `localhost:5050/twitch-raid-apcz9n:local`、実コンテナrevisionが `4da65c0`、起動ログが `全てのチャンネルにログインしました` まで進んだことを確認
- **2026-06-20**: Dokploy移行後も旧PM2用 `Auto Deploy` workflowがmain pushでqueuedになっていたため、`.github/workflows/deploy.yml` を手動実行専用に変更した。デプロイ確認はGitHub Actionsの旧workflowではなく、Dokploy/Swarmサービスの更新完了、実コンテナrevision、起動ログで確認する
- **2026-06-20**: `!chat` / Bot宛てAIメンションのOllama timeoutを通常例外と分け、`reason=timeout`、`timeoutMs`、`elapsedMs` をログへ残し、既定では `今ちょっとAIが混み合ってるD！` をチャットへ返すようにした。文面は `CHAT_AI_TIMEOUT_FALLBACK_REPLY` で変更でき、空にするとtimeout時も返信なしにできる
- **2026-06-20**: GitHub HTTPS push用tokenが無いDokploy環境で、Clip検索公開JSON publisherが `could not read Username for 'https://github.com'` を上位例外にせず、`github-auth-missing` としてスキップし、`CLIP_SEARCH_PUBLISH_GITHUB_TOKEN` / `GITHUB_TOKEN` / `GH_TOKEN` の設定を促すWARNログを出すようにした。0件同期での同じWARNは公開最小間隔で再試行を間引く
- **2026-06-20**: AIメンション会話のOllamaプロンプト再構成に向け、TDDの赤テストを先行追加。通常prompt/systemに自然な1〜2文・一語だけ禁止・検索結果優先の契約を要求し、`TwitchConの日程教えて` のような自然な未知情報質問は検索候補、`好きな食べ物教えて` のような雑談は非検索候補にする期待を追加した。エモートは検索失敗/不明/謝罪系返信で明るい `rukkaGg` より `rukkaShobobo` を優先する期待を追加し、未実装状態で対象テスト6件の失敗を確認した
- **2026-06-20**: AIメンション会話のOllama promptを「短く」中心から「自然な1〜2文」中心へ再構成。外部検索結果がある場合は命令ではない参考情報のまま事実情報として優先要約するよう指示し、検索トリガーは日程/開催/主催/開発/リリース日など外部事実語を拡張しつつ、`教えて` / `わからない` 単独の雑談では検索しないようにした。レビューで見つかった `日程` / `開催` 単語だけの過剰発火、`誰が出る？` / `いつ配信？` / `どこでやる？` の助詞付き疑問詞漏れ、`誰が好き？` / `いつ寝る？` / `どこ行きたい？` の雑談過剰発火は、正例・負例を追加して修正した。文脈エモートは不明/検索失敗/謝罪系の返信本文を先に見て `rukkaShobobo` 等を優先する
- **2026-06-20**: Dokployコンテナ内で公開JSONのcommitは成功したが、`git push --force-with-lease origin HEAD:main` が `could not read Username for 'https://github.com'` で失敗することを確認。`CLIP_SEARCH_PUBLISH_GITHUB_TOKEN` / `CLIP_SEARCH_PUBLISH_GITHUB_USERNAME` を追加し、GitHub tokenをGitコマンド引数ではなくHTTP extraHeader環境変数としてfetch/pushへ渡せるようにした
- **2026-06-20**: CRLF差分対応をデプロイ後、Dokployコンテナ内で `git commit --amend` が `Committer identity unknown` により失敗することを確認。Clip検索JSON publisherのcommit/amend時だけ固定のauthor/committer環境変数を渡し、global Git設定がないコンテナでも公開JSONをcommitできるようにした
- **2026-06-20**: サブPCDokploy/Swarmログで `Clip検索公開JSON更新をスキップ: 公開repoに未コミット変更があります` が毎分出ていることを確認。コンテナから `/mnt/e/GitHub/RukalunPage` を見ると、公開JSON以外の追跡済みファイルがCRLF差分だけでdirtyになっていたため、publisherは空白・改行だけのdirtyを検出した場合のみremote同期で破棄して公開処理を続行するようにした
- **2026-06-20**: Dokploy管理に合わせて `GIT_AUTO_UPDATE_ENABLED=false` を追加。無効時は起動時の `git pull`、GitHub更新監視、旧PM2前提の定期再起動監視を開始せず、Dokployのデプロイ管理に一本化する
- **2026-06-20**: Dokploy移行後のコンテナ起動で `TWITCH_CLIENT_ID` などが空扱いになり、Twitch token refresh が `missing client id` で失敗していた問題を修正。`Config` は `.env` の parsed 値を優先しつつ、`.env` が無いコンテナでは `process.env` をfallbackとして読む
- **2026-06-20**: OllamaMemoryHub連携を廃止し、AIメンション会話の記憶保存・参照を `CHAT_AI_MEMORY_PATH` のローカルJSONに一本化した。`CHAT_AI_MEMORY_HUB_*` は読み込まず、`!chat` とBot宛てメンションはHub APIへ接続しない。明示メモ依頼のログ伏せ字は自動学習が無効でも適用する
- **2026-06-20**: `CHAT_AI_PROMPT_REPLY_LOG_ENABLED=true` を追加。AIメンション会話の成功時に、Ollamaへ送った構築済みprompt全文と生成返信をログへ出せるようにした。現在は `prompt[1/N]` / `reply[1/N]` の複数SUCCESSログ形式で、既定は無効
- **2026-06-19**: Twitchチャットで日本語ハンドルURLがリンク化されず、ASCIIエンコードURLも読み上げが長くなるため、`!youtube` の返却URLに短縮URLを導入した。この初回短縮URLは2026-11-08に誤転送が判明し、現行URLへ差し替えた
- **2026-06-19**: `!youtube` の返却URLをYouTubeハンドルURLの短縮表記へ変更した。現在の案内先は2026-11-08の更新に従う
- **2026-06-19**: `!youtube` コマンドを追加し、指定YouTubeチャンネルURLをチャットへ返せるようにした。`!help` の一覧にも `!youtube` を追加
- **2026-06-19**: `!boom 7` のように日数を指定できるようにした。省略時は従来どおり30日、指定値はTwitch VOD保存期間に合わせて1〜60の整数だけ受け付け、期間別に5分キャッシュして `!boom 7` と `!boom` の結果が混ざらないようにした
- **2026-06-19**: AIメンション外部検索で `夏尾さんについて` のような `〜について` 質問が検索対象にならない問題を調査。この作業PCの `logs/` とPM2ログには実運用の夏尾発言は見つからず、`.env` では `CHAT_AI_SEARCH_ENABLED` 未設定のため検索無効だった。コード上も検索トリガーに `について` がなく、`tests/commands/mention-chat-search.test.ts` に失敗テストを追加して再現後、語尾の `〜について` と `について教えて/知りたい` を検索対象へ追加した。追加調査で `夏尾さんについて知ってる？` も検索候補にし、検索候補なのに検索無効または結果なし/失敗で未適用だった場合の理由ログを追加した
- **2026-06-19**: `夏尾さんについて` の外部検索ログを再確認。このPCの `logs/bot_2026-06-19.log` に出ている `夏尾さんについて` と `reason=disabled` / `reason=no_result_or_failed` はVitestの `viewer` テストログで、実運用発言は確認できなかった。`C:\Users\mlove\.pm2\logs` にアプリログはなく、PM2本体ログだけだった。ローカル `.env` は引き続き `CHAT_AI_SEARCH_ENABLED` 未設定で、DuckDuckGo Instant Answer APIへ `夏尾さんについて` を直接問い合わせても `Heading` / `AbstractText` / `Answer` / `RelatedTopics` / `Results` が空だったため、有効化後も現行endpointでは検索文脈なしになり得る
- **2026-06-19**: サブPC `E:\GitHub\twitchRaid` の `.env` を `.env.bak-ai-search-20260619155050` にバックアップし、`CHAT_AI_SEARCH_ENABLED=true`、`CHAT_AI_SEARCH_ENDPOINT=https://api.duckduckgo.com/`、`CHAT_AI_SEARCH_TIMEOUT_MS=4000`、`CHAT_AI_SEARCH_MAX_RESULTS=3` を追加/更新。`npm run build` と `pm2 restart twitchRaid --update-env` を実行し、`twitchRaid` online を確認。サブPCのビルド済み `dist/` で `夏尾さんについて` は検索候補になるが、現行DuckDuckGo Instant Answer endpointは同クエリで結果なしのため、Ollamaへ検索文脈が入らない場合は `reason=no_result_or_failed` ログで追う
- **2026-06-18**: `!chat <メッセージ>` を追加。Bot宛て `@` メンションなしでもAIメンション会話と同じOllama生成、MemoryHub文脈、外部検索、クールダウン/キュー、返信スタンプ付与を使って返信できるようにした。空の `!chat` は使い方を返す
- **2026-06-18**: サブPCログで、通常質問まで配信画像付きの `gemma3:4b` Vision経路へ流れていること、OllamaMemoryHubの`twitch` namespaceに実メモが入っていないこと、`記憶して！` やコマンド読み上げ依頼の判定漏れを確認。通常質問は画像取得せず `CHAT_AI_MODEL` へ流し、画面質問だけ `CHAT_AI_VISION_MODEL` と `images` を使うよう変更。`るっかは32歳ね。記憶して！` のような後置き記憶依頼と、`!mangaon` の読み上げ/再投稿依頼を固定拒否できるようにした
- **2026-06-18**: AIメンション会話にOllamaMemoryHub連携を追加。`CHAT_AI_MEMORY_HUB_ENABLED=true` の場合、明示メモ依頼をHubの `/v1/ingest` へ送り、`/v1/context` の関連メモを既存JSONメモと結合してOllama promptへ渡す。Hub失敗時は通常返信へfail-openし、メモ本文はログに出さない。サブPC常駐用にOllamaMemoryHub側へPM2設定 `OllamaMemoryHub` を追加し、サブPC `E:\GitHub\OllamaMemoryHub` へSSH配置してPM2 online / health OKを確認。twitchRaid側 `.env` もHub有効化済み
- **2026-06-17**: AIメンション会話でOllamaが `GG！` のような短い成功応答を返した場合に、非日本語/低情報判定だけで `policy_rejected` として無言にしないよう変更。空応答、HTTP失敗、無効応答は従来どおり無言でログ化し、勝敗質問のスコアだけ・ゲーム名だけ返答は安全定型へフォールバックする
- **2026-06-17**: `CHAT_REPLY_EMOTES` が確認済み `rukka...` 候補を含む場合、AIメンション会話の返信とRaid挨拶文で組み込みの `rukka` 候補から文脈別にスタンプを選ぶよう変更。`GG！` には `rukkaGg`、Raid挨拶には `rukkaNiceraido` を優先し、未設定時や未知候補だけの設定では従来挙動を維持する
- **2026-06-17**: `CHAT_REPLY_EMOTES` を追加し、AIメンション会話の返信とRaid挨拶文の送信直前に設定済みTwitchエモートコードを末尾へ付けられるようにした。未設定時は従来どおりで、設定値はカンマ区切り、先頭の `@` / `＠` は除去、空白入り値と重複は無視する
- **2026-06-17**: Botが使えるTwitchスタンプ一覧取得に向け、TypeScript版の再認可スコープへ `user:read:emotes` を追加。通常起動の最小スコープには含めず、再認可時だけ要求する。現ローカル `.env` はTwitch側で `invalid client secret` になるため、実認可には正しいClient Secretの反映が必要
- **2026-06-17**: AIメンション会話の返信ログを再調査。実運用ログでは `http_error status=500` が多く、HTTP失敗時だけOllama返却本文・モデル・画像有無・prompt・経過時間が不足していたため、HTTP失敗ログへ `status` / `model` / `image` / `prompt` / `elapsedMs` / `detail` を追加。`detail` はOllama JSON `error` またはテキスト本文を4KBまで短縮し、過大本文は `too_large`、読取失敗は `unavailable`、token/password/API key系はマスクする。promptは構築済みpromptではなくユーザー入力だけを短縮し、記憶依頼本文は失敗ログでも `[memory-request]` に伏せる
- **2026-06-16**: AIメンション会話に外部検索とBot側自動学習を追加。検索系質問だけDuckDuckGo Instant Answer互換APIの結果を参考情報としてOllamaへ渡し、URL/メール/電話番号/token/API key/password系は外部送信しない。`覚えて: key=value` など明示的な記憶依頼だけ `CHAT_AI_MEMORY_PATH` へatomic保存し、`CHAT_AI_MEMORY_ENABLED=true` の場合だけ同一返信からプロンプトへ注入する
- **2026-06-16**: AIメンション会話のBot側記憶をユーザー別ではなく全ユーザー共通の1個の辞書に変更。`data/chat-ai-memory.json` はルート直下のキー値を `key: value` として読む。`users` は無視し、旧 `global` 配列は移行用に共通メモとして読み続ける
- **2026-06-16**: AIメンション会話のBot側記憶機能を追加。`CHAT_AI_MEMORY_ENABLED=true` の場合だけ `CHAT_AI_MEMORY_PATH` のJSONから `global` とユーザー別メモを読み、Ollamaプロンプトへ参考メモとして渡す。メモ本文はログに出さず、適用時は件数と文字数だけ記録する
- **2026-06-16**: 配信中の新規Clip URLがDiscordへ二重投稿される問題を修正。再起動直後に配信開始監視と直近Clip同期完了コールバックが同時に `_postNewStreamClipsToSummaryThread` を呼び、保存前の同じ `postedClipIds` を見ていたため、Bot側でClip投稿を直列化し、処理中の追加呼び出しは再実行予約にするよう変更
- **2026-06-16**: Raid挨拶文が言われなくなったように見える件をサブPCログで確認。18:15のRaidは検知、shoutout、Ollama採用まで通っていたが、`chatClient.say` 成功後の本文ログが無く送信内容を追えなかったため、`Raid挨拶文を送信: target=... viewerCount=... message=...` をINFOログに追加
- **2026-06-16**: AIメンション会話でクールダウン中の追加メンションもスキップせずキュー登録し、待ち時間後に順番処理するよう変更。キュー登録時のチャット通知は出さず、内部ログだけにする
- **2026-06-16**: AIメンション会話の画像質問で、ゲーム名やタイトルを聞かれた場合は `Apex Legends` / `VALORANT` のような英字正式名称だけの返答もpolicy rejectedにせず送信するよう変更
- **2026-06-16**: AIメンション会話の診断用に、実際に送る返信を `AIメンション会話応答: user=... model=... image=... prompt="..." reply="..."` としてINFOログへ残すようにした。`policy_rejected` ではOllamaのraw返却値も短縮してWARNログへ出す。返信品質調整としてOllama temperatureを0.4へ下げ、画像付き時も画面質問/今していること/ゲーム名/試合/勝敗/スコアの質問だけ専用の短いVision system/promptへ切り替え、聞き返しや `え？` だけの返信を避け、勝敗や今後の展開は断定しないよう調整。`める！` や `スコア100` のような低情報返信、勝敗質問へのゲーム名だけの返答は破棄し、安全な定型文へフォールバックする
- **2026-06-16**: AIメンション会話の実ログで `猫！`、`左！`、`年上！` がかな未検出で捨てられ、`!manga` 系コマンド発言依頼に `マジで！？` と返していたため、短い漢字だけの日本語返信を許可し、コマンド実行・発言依頼はOllamaへ投げず `コマンドは実行できないD！` に固定補正するよう変更
- **2026-06-16**: AIメンション会話に配信画像送信を追加。`CHAT_AI_STREAM_IMAGE_ENABLED=true` のときTwitchライブプレビュー画像を取得し、OllamaのVision対応モデルへ `images` として渡す。画像取得時は `CHAT_AI_VISION_MODEL` を使い、取れない場合は通常テキストモデルへ戻す
- **2026-06-16**: AIメンション会話でOllama処理中に追加メンションが来た場合、スキップせず内部キューへ登録し、現在の返信後に順番に処理するよう変更。Ollamaは会話から自動学習せず、fine-tuned adapter/modelは外部学習後にimportする運用であることをREADMEへ明記
- **2026-06-16**: AIメンション会話の既定反応名に `nyme_ia2` を追加。通常チャットで `@にめいやボットくん` だけでなく `@nyme_ia2` でも反応し、発言者が `nyme_ia2` の場合は従来どおり自己返信防止で無視する
- **2026-06-16**: サブPC本番ログでAIメンション会話が `The operation was aborted due to timeout` になっていたため、`qwen3.5:9b` 用にサブPC `.env` の `CHAT_AI_TIMEOUT_MS` と `OLLAMA_SHOUTOUT_TIMEOUT_MS` を `30000` へ延長。`pm2 restart twitchRaid --update-env` 後、ビルド済みコードから `qwen3.5:9b` で日本語返信が返ることを確認
- **2026-06-15**: Bot Token運用の配信終了まとめで、開始通知スレッドを保証できない場合に終了まとめとクリップURLを通常Webhookへ外出ししないよう修正。スレッド未作成時はpending stateを保持し、次回監視または `!streamnotify` 復旧後に再試行する
- **2026-06-15**: AIメンション会話がサブPCの既存Ollama設定だけでは動かない問題を修正。`CHAT_AI_ENABLED` 未設定時は `OLLAMA_SHOUTOUT_ENABLED=true` かつ継承モデルがある場合だけ互換的に有効化し、モデルは `CHAT_AI_MODEL` → `OLLAMA_MODEL` → `OLLAMA_SHOUTOUT_MODEL` の順で解決するようにした。明示的な `CHAT_AI_ENABLED=false` / `0` は引き続き無効化を優先
- **2026-06-15**: AIメンション検知を改善。半角 `@` だけでなく全角 `＠` のBot宛てメンションも検知し、`CHAT_AI_IGNORED_USERS` による自己ユーザー除外はINFOログへ出して運用中に原因を追えるようにした
- **2026-06-15**: AIメンションの既定反応名を配信チャンネル名 `rukalun` から `にめいやボットくん` へ変更。自己返信防止の既定除外ユーザーは `nyme_ia2` にし、日本語aliasの部分一致も拾わないようUnicode境界判定にした
- **2026-06-15**: AIメンション会話の既定クールダウンを5秒へ短縮。Ollama処理中またはクールダウン中にスキップしたメンションは、理由と対象文をチャットへ短く返すようにした
- **2026-06-15**: サブPCのOllamaで `qwen3.5:9b` を検証。モデルはインストール済みでロード可能だったが、`think:false` なしの `/api/generate` はthinkingだけで `response` が空になったため、通常チャットAIとRaid挨拶文の生成リクエストへトップレベル `think:false` を追加
- **2026-06-15**: サブPCではClip DB同期が動いているのに公開Clip検索JSONが更新されない問題を調査。RukalunPage公開repoが履歴整理後にローカルahead/remote behindとなり、publisherが開発commit保護としてスキップしていたため、公開前に `git cherry -v <remote>/<branch> HEAD` で同等patchを判定し、公開JSONだけを変更するBot同期commitまたはremoteに同等patchがあるcommitだけならresetできるようにした。`+` の非Bot commitは引き続き保護し、ログに保護/破棄可能commit数を出す。pushは `HEAD:<branch>` にして、checkout branchと公開branchが違っても反映先を固定した
- **2026-06-15**: 通常チャットでBotへ `@` メンションした時だけOllamaで短い日本語返信を返すAIメンション会話を追加。初回版は既定無効、自己返信除外、60秒クールダウン、Ollama処理中スキップ、失敗時無言、失敗理由ログ、コマンド非介入として実装。配信画面をAIへ渡すVision質問応答は次フェーズとして分離
- **2026-06-15**: 定期おすすめコメントを読み上げ対象にするため、投稿文の先頭 `!` を外し、`【定期】配信開始から...` で送るよう変更
- **2026-06-15**: `!game` コマンドを追加。固定候補ではなくTwitchに残っている過去アーカイブVODのゲーム名から1件を選び、`ゲーム候補：...` 形式でチャットへ返すようにした。候補一覧は5分キャッシュし、`!help` の一覧にも `!game` を追加
- **2026-06-14**: `!x` コマンドを追加し、`https://x.com/rukalunlol` をチャットへ返せるようにした。`!help` の一覧にも `!x` を追加
- **2026-06-14**: `!site` コマンドを追加し、Clip検索サイトのURLをチャットへ返せるようにした。`!help` の一覧にも `!site` を追加。現在の返却先は2026-08-28にVercelへ移行済み
- **2026-06-13**: 配信中にClip検索サイトとグッズを交互に案内する定期おすすめコメントを投稿する機能を追加。投稿文は読み上げ回避のため先頭 `!` 付きにし、配信開始から1時間後、以降1時間ごとに2種類をローテーションする。`CHAT_RECOMMENDATION_ENABLED=false` で停止、`CHAT_RECOMMENDATION_INTERVAL_MINUTES` で間隔変更できる。Clip検索の案内先は2026-08-28にVercelへ移行済み
- **2026-06-13**: Discord配信開始通知EmbedのTwitchプレビュー画像URLに、配信ID優先の `stream_id` または開始時刻fallbackの `stream_started_at` クエリを付けるよう変更。通常通知と `!streamnotify` の両方でDiscordの画像キャッシュを配信単位に分け、同じ過去画像が表示され続ける問題を抑止する。投稿確認ログに `streamPreviewImage` も出し、サブPCで実URLを確認できるようにした
- **2026-06-12**: RukalunPage側の履歴を手動で戻した後、サブPCの公開repoが古い `origin/main` を見たまま `--force-with-lease` して `stale info` になったため、Clip検索JSON自動公開の前に公開repoで `git fetch origin main` を行うようにした。ローカルだけに残ったcommitがBot同期commitだけなら `origin/main` へ戻してから再生成し、開発commitや未コミット変更がある場合はスキップして破壊しない
- **2026-06-12**: Clip検索JSON自動公開で、保存0件かつ無効化0件の同期時刻だけの更新は、直前HEADがBotの `Clip検索JSONを同期時刻更新` commitの場合だけamendして `--force-with-lease` でpushするようにした。直前HEADがCodexなどの開発commitの場合や、Clip追加・復活・削除/非公開化がある同期は通常commit/pushのままにした
- **2026-06-12**: 公開Clip検索画面を `RukalunPage` リポジトリへ分離。twitchRaid側の `docs/` は新URLへの互換リダイレクトだけにし、公開JSONと公開用 `assets/rukalun` は `RukalunPage` 側で管理するようにした。`CLIP_SEARCH_PUBLISH_REPO_DIR` を追加し、Botの同期後JSON自動公開は別Git repoへcommit/pushできる
- **2026-06-12**: 14:03作成Clipが `14:10:26 JST` の公開JSONへ一度入った後、`14:12:26 JST` の同期で消える挙動を確認。直近削除確認が新規ClipのTwitch API反映揺れを削除/非公開扱いにできてしまうため、作成から2時間以内のClipは直近同期の無効化対象から外し、旧ロジックで無効化済みの場合も直近同期時に有効へ戻すようにした
- **2026-06-12**: 削除済みClipが直近同期後も公開JSONに残る問題を修正。直近同期でDB既存Clipが一覧から消えた場合は `getClipsByIds` で個別確認し、返らないClipだけ `unavailable_at` を付けるようにした。`unavailable > 0` の同期は保存0件でもClip検索JSONを即時公開し、全期間バックフィル競合時は日次再走査の `daily_reconcile_at` を更新しない
- **2026-06-12**: `!help` の返信文頭に `!` を付け、読み上げ対象になりにくいヘルプ一覧にした
- **2026-06-12**: `!help` コマンドを追加。チャット1通で基本/Clip/統計/漫画/管理系の主要コマンド一覧を返し、`!mangaon` / `!mangaoff` も含めて確認できるようにした
- **2026-06-12**: Twitch側のClip一覧API反映遅延対策として、直近Clip同期の既定取得窓を1時間から6時間へ拡大し、`.env` の `TWITCH_CLIP_RECENT_WINDOW_MINUTES` で調整可能にした。`saveClips` の返り値は新規/復活Clip数に変更し、既存Clipの再保存でClip検索JSON自動公開が毎分走らないようにした。直近同期ログは `fetched` / `saved` / `windowMinutes` を出す
- **2026-06-12**: Clip検索ページのfavicon/Apple touch icon/ICOを `docs/assets/rukalun` 配下の `Hi-112px.png` 由来に変更し、旧 `docs/assets/clip-search-favicon.png` / `docs/assets/apple-touch-icon.png` / `docs/favicon.ico` を削除。画面内のブランドマーク、入口ページ、ボタン小アイコンも `rukalun` 素材参照へ寄せた
- **2026-06-12**: `docs/assets/rukalun` の提供画像を使い、Clip検索画面のヒーロー画像とOGP画像を軽量派生画像へ差し替え。旧生成OG画像は削除し、公開ページ/入口ページ/旧URL互換ページのOGP/Twitter画像を `assets/rukalun/clip-search-og.png` に統一
- **2026-06-11**: Clip検索公開JSONの自動pushをGit更新監視とself-hosted `Auto Deploy` が検知し、Botが数分おきに自己再起動して起動時バックフィルを繰り返す問題を修正。`docs/clip-search-data.json` だけの更新ではBot内Git監視はpullのみ、`Auto Deploy` は `paths-ignore` で非起動にした。DB総件数と公開件数の差は、削除/非公開化で `unavailable_at` が入ったClipを公開JSONから除外しているため
- **2026-06-11**: GitHub Pages Clip検索画面のSP検索トグルを調整。条件概要テキストと右端の `▽` を別カラムに分け、開閉アイコンが右側に固定されるようにした
- **2026-06-11**: GitHub Pages Clip検索画面で、作成日時が3日以内のClipに `NEW` マークを表示するようにした
- **2026-06-11**: Clip同期ログでは `直近clip同期完了: saved=0` が続いていたが、GitHub Pages用 `docs/clip-search-data.json` が再生成・pushされず `Clip最終同期` が古いままになる問題を修正。`CLIP_SEARCH_AUTO_PUBLISH_ENABLED=true` で同期後に公開JSONを自動生成し、保存0件でも既定5分ごとにmainへcommit/pushするようにした
- **2026-06-11**: GitHub Pages Clip検索画面のSP表示で、上部検索条件を開閉式に変更。初期状態は折りたたみ、条件概要を表示して検索結果の縦領域を確保するようにした
- **2026-06-11**: GitHub Pages Clip検索画面用faviconを生成。`docs/assets/clip-search-favicon.png`、`docs/assets/apple-touch-icon.png`、`docs/favicon.ico` を追加し、公開3ページから参照するようにした
- **2026-06-11**: GitHub Pages Clip検索画面へOGP/Twitter Card/JSON-LD/canonical/descriptionを追加し、生成画像 `docs/assets/clip-search-og.png` をOG画像とヒーロー背景に設定。`?q=検索語` で初期検索できるようにした
- **2026-06-11**: GitHub Pages Clip検索画面へサムネイルとゲーム名表示を追加。公開JSONに `gameName` / `thumbnailUrl` を追加し、必要時は `--enrich-from-twitch` でTwitch APIから補完できるようにした
- **2026-06-11**: `docs/index.html` を公開Clip検索入口に変更し、内部仕様書は `internal-docs/twitchraid-bot-zukan.html` へ移動。旧仕様書URLもClip検索入口へ案内するだけにした
- **2026-06-11**: Clip検索画面のページ内再生を撤去し、各カードは `Twitchで見る` の外部リンクのみへ変更
- **2026-06-11**: 直近Clip同期で保存件数が0件でも同期確認できるよう、サブPCDBから `docs/clip-search-data.json` を再生成し、`JSON生成` と `Clip最終同期` を最新時刻へ更新
- **2026-06-11**: GitHub Pages Clip検索画面に古い順とお気に入り機能を追加。お気に入りはブラウザlocalStorageにClip IDと登録時刻だけ保存し、`お気に入り順` では登録が新しいお気に入りを先頭へ並べる
- **2026-06-11**: 公開予定のGitHub Pages Clip検索画面から、Bot仕様書リンク、データソース表示、内部運用説明を削除。内部仕様書からClip検索画面へのリンク導線も外した
- **2026-06-11**: GitHub Pages Clip検索画面にページ内再生を追加。各Clipカードの `ページで再生` からTwitch Clip iframeを1つのプレイヤーパネルへ読み込み、`parent` は現在ホスト名、`autoplay=false` で埋め込む
- **2026-06-11**: GitHub Pages Clip検索画面にClip最終同期時刻を追加。`clip_sync_state.recent_sync_at` を `clipSync.recentSyncedAt` として公開JSONへ出し、画面ではJSTの秒単位で表示
- **2026-06-11**: GitHub Pages用Clip検索画面 `docs/clip-search.html` を追加。サブPCのSQLite Clipキャッシュから `docs/clip-search-data.json` を生成し、タイトル/作成者名検索、作成者フィルタ、並び替え、追加表示に対応
- **2026-06-10**: `!clipsearch <キーワード>` を追加。SQLite Clipキャッシュのタイトル/作成者表示名を部分一致検索し、`clipsearch:<検索語>` 履歴で重複を避けて1件URLを返す
- **2026-06-10**: Ollama Raid挨拶文の配信情報補完を調整。AI文がゲーム名とタイトル主要部を既に含む場合は、`配信では...` の長い定型紹介文を追記せず、完全に抜けた項目だけ最小限補うよう変更
- **2026-06-09**: Ollama Raid挨拶文の採用/フォールバック理由ログを追加。冷間ロード対策として既定タイムアウトを15秒、keep_aliveを30分へ変更し、AI文がゲーム名/配信タイトルを落とした場合はコード側で補って採用するよう変更
- **2026-06-09**: 配信開始通知の二重送信を防ぐため、配信まとめスレッド保証処理が開始通知を自動再投稿しないよう変更。保存済み `startMessageId` が無い競合タイミングでは送信せず、必要時は `!streamnotify` で明示的に再送する
- **2026-06-08**: 配信終了まとめ後も開始通知スレッドをアーカイブしないよう変更。既存通知にスレッドが建っていないように見えた原因は、スレッド作成後に `archived=true` になっていたため
- **2026-06-08**: 配信開始通知を `@everyone` 付きDiscord Embedへ変更。タイトル、ゲーム名、視聴者数、Twitchプレビュー画像をEmbedに入れ、Bot API/Webhookどちらの投稿でも同じ見た目になるようにした
- **2026-06-08**: Ollama Raid挨拶文をコード側で250文字以内へ制限。プロンプトから `250文字以内` の数値指示を外し、モデルが文字数を人数として誤読するリスクを下げる
- **2026-06-08**: Ollama Raid挨拶文の低人数ネガティブ表現を禁止。AI入力からRaid人数を外し、`人数少なかった` / `少人数` / `寂しい` 系の生成文は採用せず固定Raid挨拶文へフォールバックする
- **2026-06-08**: Ollama Raid挨拶文を紹介文として強化。AI文にゲーム名と配信タイトルが含まれない場合は採用せず、何をして遊んでいたかが手短に分かる文だけを使う
- **2026-06-07**: Raid時の挨拶文をOllamaで生成する任意機能を追加。`OLLAMA_SHOUTOUT_ENABLED=true` と `OLLAMA_SHOUTOUT_MODEL` 設定時だけ、サブPC上のOllama APIへ1通のRaid挨拶文を依頼し、失敗時は固定Raid挨拶文へフォールバックする。生成文は `@ユーザー名` とURLを保証し、絵文字は除去する
- **2026-06-07**: 配信開始通知直後のスレッド補完で、保存済み `startMessageId` からスレッド作成に失敗しても同じ開始処理内では開始通知を投稿し直さないよう修正。クリップ/終了まとめ前の保証処理では従来どおり必要時のみ再投稿する
- **2026-06-06**: ソース側の性能レビュー反映として、通常コメント1件ごとの配信まとめstate JSON同期書き込みを廃止。`StreamSummaryCountBuffer` で30秒デバウンスし、Raid/停止/配信終了時は即時flushするよう変更
- **2026-06-06**: GitHub Pagesの仕様書を `docs/index.html` に一本化し、`docs/typescript-bot-spec.html` は統合先への案内ページへ変更。図解中心のTypeScript版総合仕様書として、配信通知、Clip同期、Raid情報、shoutoutキュー、Boom集計、フォールバック、品質ゲートを追記
- **2026-06-06**: PM2プロセス名の記述を本番運用に合わせて `twitchRaid` に統一
- **2026-06-06**: 配信開始通知が漏れた時の復旧用に、管理者限定の `!streamnotify` コマンドを追加
- **2026-06-06**: 配信開始通知へ `🔴 配信URL: https://www.twitch.tv/rukalun` の表示を復元
- **2026-06-06**: サブPC本番ログで配信開始通知が `Discord bot message failed: 403` により停止していたことを確認。`DISCORD_WEBHOOK_URL` が設定済みだったため、配信開始通知・配信終了まとめ・配信中クリップ投稿でBot API失敗時にWebhookへフォールバックするよう修正
- **2026-06-02**: 配信終了まとめを追加。配信中状態をJSONに保持し、再起動後も未投稿まとめを復元してDiscordへ再試行。クリップはまとめメッセージのDiscordスレッドへ投稿可能
- **2026-06-02**: フォーラム/メディアチャンネルWebhook向けに、Bot Tokenなしで `thread_name` から配信まとめスレッドを作るWebhook-onlyモードを追加
- **2026-06-03**: Bot Token方式を配信開始通知スレッド化へ変更。配信開始通知から作成したスレッドへ、配信終了まとめとクリップを投稿
- **2026-06-03**: 再起動時に同一タイトルで開始通知がスキップされても、配信まとめstateにスレッドIDがなければ開始通知メッセージからスレッド作成を補完するよう修正
- **2026-06-03**: Discordへ投稿する配信開始通知と配信終了まとめから、配信URL行を一度削除（2026-06-06に開始通知の配信URL行を復元済み）
- **2026-06-03**: 配信中の新規クリップを1分ごとの直近同期で検知して配信まとめスレッドへ随時投稿するよう変更
- **2026-06-03**: 配信まとめ系のDiscord投稿をWebhook優先からBot API優先へ変更。Bot TokenとチャンネルIDがあればWebhook URLなしで開始通知、クリップ、終了まとめを投稿可能
- **2026-06-03**: Clipキャッシュを配信していない時間に1日1回再走査し、削除済みなどTwitch APIから返らなくなったClipを無効化して候補から除外するよう変更
- **2026-06-03**: `!boom` の集計対象が直近20配信へ戻っていたデグレを修正し、過去30日間集計と総配信時間表示へ戻した
- **2026-06-03**: `!boom` の長文読み上げを避けるため、返却文言の先頭に `!` を付けるよう変更
- **2026-05-31**: GitHub更新検知後の再起動をクールダウン対象外に変更。pull/build成功後は即PM2再起動をトリガーする
- **2026-05-30**: `!boom` の取得を最大4本並列にし、5分キャッシュで再実行時の応答を高速化
- **2026-05-30**: `!boom` のGraphQL 400失敗を修正。Twitch persisted query と公開Client-IDフォールバックを使い、チャプターが空の単一ゲーム配信はVODメタデータで集計
- **2026-05-30**: `!boom` を追加。直近20配信のVODチャプターから、1時間以上遊んだゲーム別トータル時間を表示
- **2026-05-29**: サブPC側ログを確認。`twitchRaid` はPM2上で online、PM2 error log は空、`data/clips.sqlite` は2736件・全走査窓 completed で稼働中
- **2026-05-25**: `!myclip` のSQLiteキャッシュ検索を解決済みユーザーID対応にし、ログイン名と表示名が違うユーザーでもキャッシュから選択できるよう修正
- **2026-05-25**: クリップ全期間走査をSQLiteキャッシュ化し、起動中の新規クリップは直近同期で反映
- **2026-05-25**: 初コメ保存と `!firstcomment` を削除。当時の `!clip` / `!myclip` を高速ページング最大1000件へ変更（現行のコマンド実運用フォールバックは最大200件）
- **2026-05-25**: `!clip` / `!myclip` を日付窓ページング取得へ変更し、表示履歴で重複をなるべく回避
- **2026-05-25**: ユーザー別初コメを SQLite に保存し、`!firstcomment` 本人表示を追加。過去アーカイブ抽出は無効化
- **2026-05-11**: `!shoutout <ユーザー名>` デバッグコマンドと権限設定 `SHOUTOUT_ADMIN_USERS` を追加
- **2026-05-11**: shoutout修正を `main` に反映。Git更新後の build と再起動クールダウン時の注意を追記
- **2026-05-11**: レイド自動シャウトアウトを Bot/Moderator ユーザーコンテキストで実行するよう修正
- **2026-03-22**: TypeScript移植 + PM2管理対応（v2.0）
- **2026-03-22**: 仕様ドキュメント作成（docs/ディレクトリに4ファイル追加）
- **2026-03-21**: パフォーマンスチューニング＆コードレビュー修正

## AIエージェント設定

Matt Pocock Skills のプロジェクト設定を `docs/agents/` に保存しています。

- Issue管理: GitHub Issues（外部PRは自動トリアージ対象外）
- トリアージ: `needs-triage` などの既定5ラベル
- ドメイン文書: 単一コンテキスト構成

詳細は `docs/agents/issue-tracker.md`、`docs/agents/triage-labels.md`、`docs/agents/domain.md` を参照してください。
