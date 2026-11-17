# 词力2048 · 英语词表备考

产品名 **词力2048**（旧名「词汇冲刺」，2026-11-16 改名；`com.vocab.sprint`、APK 文件名 `vocab-sprint.apk` 与站点域名保持不变，改了就是另一个应用、覆盖安装会失败并清掉进度）。本地自用 + 手机云端访问的英语词汇冲刺站：词库由《新视野大学英语》B1U1–B2U5 课后词表（拍照提取，764 条）与大学英语四级大纲词表（4537 条）拼成，共 **10 个可选词库、5301 条**。打开就是冲刺界面，顶栏是「战绩 / 冲刺 / 单词本 / 沉淀 / 作文 / 设置」六个入口。

## 跑起来

```bash
npm install
npm run dev      # http://127.0.0.1:5174
```

改动词表或校验逻辑后：

```bash
npm run lexicon  # 重新解析 scripts/wordlist_raw.txt + scripts/cet4_raw.txt → src/data/lexicon.json
npm run corpus   # 合并 scripts/corpus_src/B2U*.json → src/data/composition.json
npm run smoke    # 出题、拼写判定、冲刺/沉淀状态机、备份文件、语料卡的自检（无浏览器）
npm run build    # 解析词表 + 校验语料 → 类型检查 → 打包 dist/
```

## 冲刺

选中词库里的词条一轮到底（默认全选，可只挑一个单元、也可单元 + 四级混着来）：

- 第一次遇见考「看英文选中文」，失败无惩罚，第二次照常轮到。
- 单词第二次遇见改用页面内键盘拼写（不走系统输入法，避免联想提示答案）；词组和专有名词永远停在选择题，连对两次算掌握。
- 拼对排到队尾并标记已掌握，之后再错立刻撤销；拼错插回队列第 3 位马上重考。
- 答对换来 2048 的一步移动（方向自选，无效方向不消耗这一步），答错立刻生成一个新数字并锁住移动。
- **满格警示**：16 格全满时答错落不进新数字，本来一点代价都没有。现在那种局面改成记一次警示——整盘泛红抖一下、盘沿留一圈红、右上角显示「警示 n/3」；连着三次直接判负（重开按钮会写「满格三次警示，重开」），**答对一次清零**。没满格时照旧落新数字、警示不涨，移动本身也不清警示。计数存在棋盘的 `warn` 字段里，旧存档没这个字段，`normalize` 一律补 0。
- 每答完一题**不管对错都自动朗读一遍英文单词**，判定卡上的「朗读」按钮再听一次。
- 判定卡下面那对「进沉淀 / 不进沉淀」是自评：答对了仍觉得自己没掌握就点「进沉淀」，答错了认定是手滑就点「不进沉淀」。它**只改沉淀名单的去向**，本轮队列、掌握标记、2048 一律不动；同一道题再次作答会把自评清回默认（答错过就进）。
- 全部词条掌握一次即出完成报告（本轮词条数、用时、正确率、拼写关通过数、2048 最高分），可选择继续抽查。

顶栏「词库 N/9」那个按钮打开词库面板，**冲刺跑到一半也能加减**：

- 勾选一个词库＝它里面还没轮到、也没掌握过的词整批**接在当前队列后面**，当前这道题和已答记录一律不动。
- 取消勾选＝只把队列里**还没轮到**该库的词撤掉，答过的对错保留（沉淀仍按这些错题收词）。
- 面板按库显示总条数、已掌握数、当前在队数；「全选 / 全不选」批量操作。
- 之后每次换词库都整库进、整库出，**不会影响正在跑的这轮**：进度全按词条 `id` 存，新词库不会让老存档作废（见「进度保存」）。

手机竖屏下题目在上、2048 在下，一屏放得下，键盘可折叠（词库面板占用题目那一行，可整段滚动）。队列位置、选中的词库与掌握标记存在 `vocab.sprint.v1`，刷新接着刷。

## 战绩

顶栏第一个入口，把 `vocab.days.v1` 那份按天计数摆成一张 1080×1350 的竖版海报：今天与本周各一块，五个数依次是作答、正确率、新增掌握、沉淀通关、2048 最高分。页面上看到的那块画布就是导出的那张 PNG，不做第二次排版。

- **签到**：当天净新增掌握达到目标（预制 30，设置里 10–60 可调）算签到成功；断一天连签归零，连签与最长都只回看存档留存窗口（120 天）。判据只用冲刺那个「新增掌握」，沉淀通关不计。
- 没签到时出图入口整排置灰，海报右上角的徽章写「还差 N 词签到」。
- 出图分两条路：浏览器走 `navigator.share`，不支持就退成下载 PNG；App 里 WebView 既没有 `navigator.share` 也吃不下 `blob:` 下载，所以改成把 PNG 摊成整屏图片，长按保存或直接截图——这条路不用重出 APK。

## 单词本

顶栏第三个入口，5301 条全在这里查，不写任何进度：

- 筛选按**词库**：全部 / 十个词库各自 / 「共有」。教材单元与四级都收了的词形（236 个）在两边的筛选里都能查到——归属按词形算，不是按那一条 `id` 算，所以「abandon 在 B1U1」和「abandon 在四级」会互相认出来。
- 搜索框同时匹配拼写和中文；一行一点即可朗读。
- 每行右侧的标签是这条词形出现过的词库号，另带「已掌握 / 错 N」——读的是冲刺那份存档，单词本自己不落盘。
- 一次渲染 120 条，点「再显示 120 条」往下接，手机上五千行不会卡住滚动。

## 沉淀

顶栏第四个入口。名单来源是**当前这轮冲刺里答错过至少一次的词**（`sprint.items[id].wrong > 0`），再按判定卡上的自评覆盖一次（`items[id].mark`：`'in'` 硬拉进来、`'out'` 判成手滑踢出去），把它们收进 `vocab.deposit.v1` 单独多轮反复练：

- 题型沿用冲刺：单词拼写，词组与专有名词看英文选中文。答完同样自动朗读。
- **连对两次**才算沉淀到位并移出名单（`DEPOSIT_STREAK = 2`）；中途答错连对清零并插回队列第 3 位马上重考，答对则排到队尾换点间隔。
- 名单练空出本轮报告，可「再练一轮」（重洗队列、连对清零、累计对错保留）或「重收名单」（按冲刺现在的错过词重建）。
- 2048 与冲刺共用同一份棋盘（仍存在 `vocab.sprint.v1`），所以沉淀里答对同样能推动那一步。
- 冲刺重开、继续抽查都不会改动已经收进来的名单；只有点「重收名单」才会覆盖它。
- 「重新开始」/报告里的「再来一轮」会重洗冲刺队列并清掉本轮掌握标记，而答错记录只存在冲刺这一份档里。所以沉淀区为空、本轮又有该沉淀的词时，这两个按钮会先把这批词自动收进沉淀再洗牌，错题来源不会被洗掉；沉淀区已经有一批在练时不动那批。

## 作文语料

顶栏第五个入口，覆盖 Book2 四个单元的作文表达素材：每单元 **68 张卡**，全套 **272 张**，分五类——

| 类别 | 每单元 | 说明 |
| --- | --- | --- |
| 常用词汇 | 18 | 高频实词，如 `accomplish` `bias` `cherish` |
| 专业词汇 | 12 | 学科术语，如 `algorithm` `gender stereotype` `the fossil record` |
| 常用表达 | 14 | 短语与句型，如 `as far as I am concerned` `at stake` |
| 高级表达 | 12 | 升格用词与句式，如 `serendipity` `entrenched`、`So rapid is… that…` 倒装 |
| 例句 | 12 | 可整套背诵的成句，`use` 标注用途（点题、因果、对比、结论） |

- 卡片**正面只有中文含义**，点一下翻出英文，再点翻回；英文面还会带「怎么用」（搭配、替换哪个朴素说法）和例句。
- 列表按类别分成几段，自上而下连续滑动即可翻找；手机上单列铺满宽度。顶部两行筛选：单元、类别（至少留一类）。
- 语料是只读数据，不进 localStorage、不进备份文件，所以翻卡状态刷新会重置，进度也永远不会被它影响。

## 设置

显示与发音（音色、语速）、学习数据（导出 / 导入备份、清空进度）、模型通道（MiniMax 国内/国际、OpenAI、DeepSeek、通义、Kimi、本机 Ollama 预设）、批量生成例句与助记、清空进度、版本（站点 / App 版本号与新包提醒）。

## 进度保存

进度是**自动保存**的：每答完一题就把冲刺队列、掌握标记、沉淀名单与计数、2048 棋盘写进本机 localStorage（`src/lib/store.ts`），站内没有任何「保存」按钮，也不需要用户做保存动作。

跨设备、跨浏览器搬运走**备份文件**，同样不依赖任何后端：

- 设置页「学习数据 → 导出全部进度」下载一个 `vocab-backup-日期.json`，内容是那几个 `vocab.*` key 的原样快照；在另一侧「导入并覆盖」选回这个文件就接着上次继续。
- 文件里带**全库指纹**和**逐库指纹**（对词条 `id` 序列做 FNV-1a，见 `src/lib/backup.ts`）。加一个新词库不该让老备份作废，所以拦下来分两档：
  - 备份里出现了当前词库没有的词条 → **硬拒**（序号对不上，导入会把进度静默安到别的单词上）。
  - 词条全都认得、只是指纹不一致 → 弹一次确认，提示是哪个词库换过版，点了才收。
- 站点这边同理：`normalize()` 只剔掉认不出的 id，**绝不重开正在跑的这轮**；老存档没有 `scope` 字段时按这一轮实际碰过的词反推词库，跑空的那一轮退到已答记录里认。
- 模型通道的 `apiKey` 永不进备份文件。
- 无痕模式、微信内置浏览器、手动清站点数据都会把 localStorage 整份抹掉，所以常用那台设备建议隔段时间导一份留底。

## 词表数据

一个词库 = 词表里的一个单元行，所以「教材九单元 + 四级」就是十个整体，`npm run lexicon` 把 `scripts/wordlist_raw.txt` 与 `scripts/cet4_raw.txt` 两份源按顺序拼起来解析。四级整体成一库（`CET4`），**不拆成假单元、也不并进教材单元**——教材那九个单元是拍照分批录进来的，分组以那侧为准。

`scripts/wordlist_raw.txt` 是 PDF 的逐行文本（PDF 硬换行，一条释义可能跨两三行）。`scripts/build-lexicon.mjs` 负责拼接与拆分：

- 相邻两行首尾都是 ASCII 才补空格，否则直接相接（中文按字断行）。
- 词性只在「词头之前的第一个 token」和「释义内部」两处识别，`abbr.` 这类括号注释不会被误当成词头词性；重复词性去重，`&` 两侧留空格、`/` 两侧不留。
- PDF 把连字符提取成了间隔号，词头里的 `·` `・` 一律还原成 `-`。拼写判定时连字符可写可不写，`breath-taking` 与 `breathtaking` 都算对。
- 原表里 `(原图无，跳过)` 的占位条目会被剔除，并在 `scripts/lexicon-report.txt` 记录。
- 自检：序号必须递增、英文词头不许残留词性或间隔号、释义里不许残留词性、每条都要有释义，有问题就退出码 1。

四级那 4540 行来自 GitHub 上的 `mahavivo/english-wordlists`（`CET4_edited.txt`，一行一条「单词 [音标] 词性.释义」），`node scripts/build-cet4.mjs 源文件` 清洗成 `scripts/cet4_raw.txt` 后再进 `npm run lexicon`。源表的毛病都在这一步处理掉：音标里夹的 PDF 私用区乱码、音标后漏空格（`lightning]n.`）、词性漏句号（`prep 在…之中`）、拼错的词性（`ini.`）、词性前的括注（`(缩作 OK)`）、词头括注变体（`systematic(al)` / `toward(s)` → 挪进释义写成「亦作」）、同形重复词头（合并词性与释义）。**`a.m` `B.C.` `i.e.` 这类靠点号构成的缩写不收**——页面内键盘只有字母、撇号和连字符，点号敲不出来；`--raw` 可以指定别的源文件重建。

条目 `id` 形如 `B1U1-words-8`（单元-分节-原表序号），重新解析也不会变，所以进度和 AI 资料都按 `id` 认，不依赖数组下标。

## 语料数据

`scripts/corpus_src/B2U1..U4.json` 是作文语料的唯一真相，`scripts/build-corpus.mjs` 合并成 `src/data/composition.json`（改内容改源文件，别直接改产物）。四单元的选题取自词表本身的主题：U1 科技与创新、U2 旅行与行走、U3 现代生活与幸福感、U4 性别、身份与文化传承。构建前的硬校验：

- 每单元每类的条数必须正好是 18/12/14/12/12，`id` 必须是 `B2U2-p07` 这种「单元-类前缀+序号」且序号连续，缺号、多号、重复号都退出码 1。
- 中文面必须是中文且不超过 40 字（例句面 60 字），英文面必须纯 ASCII——不许残留词性标记（`n.` `vt.`）、间隔号或中文引号。
- `sentence` 类必须以句号/问号/感叹号收尾，且不得再另带 `eg`；`word/term/phrase` 三类每张都必须带一句 `eg`；`advanced` 可以是单词也可以是整套句式，句式就允许不另带例句。
- 全套 272 张的英文面不得互相重复（忽略大小写），产物按类别、再按 `id` 排序，重复构建字节级一致。

## 关于 AI 例句

例句、搭配、助记由你自配的模型生成，默认一条都不生成，在「设置 → AI 例句与助记」里选中单元后手动开始，每 12 条一批、3 路并发，结果存 `vocab.ai.v1`。生成过的词条，冲刺判定卡下方会附带那句例句和中文翻译。`apiKey` 只写在 localStorage，不入仓库、不入文件。没配模型也不影响冲刺——那部分完全离线可用。

## 存储键

`vocab.sprint.v1`（冲刺队列、选中的词库 `scope`、掌握标记、2048 棋盘与 `canMove`）、`vocab.deposit.v1`（沉淀名单与每词对错、轮次）、`vocab.settings.v1`、`vocab.ai.v1`（AI 例句，判定卡会显示）、`vocab.llm.v1`。`vocab.progress.v1` 和 `vocab.records.v1` 是学习 / 测试旧版块的档案，当前界面只读不写，只有设置页的「清空学习进度」会动它们。

## 云端版本

`dist/` 镜像到 `D:\StudyWeb\.sites\vocab\dist` 后通过 Qoder Sites 发布，公开地址：<https://vocab-sprint-yc5z6ejvpmh.qoder.website>。纯静态站点，没有账号与远端数据库，所以手机上的进度依然只在那台设备的浏览器里——换设备靠导出 / 导入备份文件。

`public/app.json`（`{version, notes, download}`）随站点一起发布，是 App 里「有新包」提醒的唯一来源。

## 安卓 App

`android/` 是 Capacitor 7 的壳，**不含任何业务代码**：`server.url` 直接加载上面那个线上地址，所以改了站点就是改了 App，只有壳本身（图标、权限、版本号）需要重新出包。

- `capacitor.config.ts` 里 `allowNavigation` 必须带上这个域：安卓那侧靠它把远程 HTML 走本地代理并注入桥，桥在才有原生朗读、返回键和 `App.getInfo()`。
- 桥靠 `src/lib/appshell.ts` 和 `src/lib/tts.ts` 里显式 `import` 的 `@capacitor/core` / `@capacitor/app` / `@capacitor-community/text-to-speech` 注册（`cap.Plugins` 只认 JS 侧的 `registerPlugin`，光靠运行时探测取不到东西）。`inApp()` 为 false 时这些路径全部短路，浏览器行为不变；`npm run smoke` 里那条 `inApp() === false` 守的就是这一点。
- 朗读优先走 `@capacitor-community/text-to-speech`（Android WebView 里没有 `speechSynthesis`），网页那套只作回退。
- **App 里不跟随系统默认音色**：安卓音色表排第一的经常是中文引擎，拿它念英文就是「hobby 读成哈比」。`src/lib/tts.ts` 在第一次朗读时探一次 `getSupportedVoices()`，挑 `lang` 以 `en` 开头、名字带 Google / Natural / Neural 的那一个，探不到才退回系统默认。设置页的音色下拉仍只在浏览器出现。
- 浏览器侧同理：没手动选音色时不交给页面默认音色，`pickVoice()` 按「设置里选的那条 → 在线/神经类英文音色 → 表头」挑。
- 进引擎前还有一层文本清洗（`src/lib/ttstext.ts`，纯函数、被 `npm run smoke` 直接调用）：`sb.` / `sth.` / `etc.` / `e.g.` 展开成全称，`be / get / feel burned out` 的并列斜杠读成停顿，`no more ... than` 的省略号整段删掉，括号只脱壳不删内容（`in advance (of sth.)` → `in advance of something`）。自检要求 5301 条词头清洗后不再残留任何括号、斜杠、缩写或省略号。
- 剩下的引擎侧限制：专有名词（`Dhahran`、`Eldar Shafir`）和 `Cévennes` 只能听引擎自己的读法，站内不做音标转写。
- 返回键：判定卡或词库面板开着 → 先关掉它（判定卡优先）；不在冲刺页 → 回冲刺页；否则退出应用。
- **App 与浏览器是两份 localStorage**，装 App 不会带过来浏览器里的进度，第一次要在「设置 → 学习数据」导入浏览器那侧导出的 .json。
- 版本号只有 `package.json` 一处：`android/app/build.gradle` 读它算 `versionName` / `versionCode`，站点里 `__APP_VERSION__` 也来自它。发版顺序是「跑 `release.yml` 出包 → 把新包下到本地 `apk/vocab-sprint.apk` → 更新 `public/app.json` → `npm run build && npm run stage` 发布站点」，反了会提示有新包却下不到对应版本。

出包（GitHub Actions，仓库公开）：

仓库建成 Public 而不是 Private，是为了 Release 的下载地址谁点开都能直接下载——私有仓库反过来要登录才能取，没被邀请的人干脆 404。公开的是词库和脚本，不是任何凭据：模型 key 只存在各人浏览器的 localStorage，签名密钥全在仓库 secret 里。

1. 建一个空仓库 `Ayin-ay/VocabWeb`（Public，**别勾初始化 README**），remote 指过来推上去。
2. Actions → 「生成签名用的 keystore」→ Run workflow，下载 artifact 里的 `release.keystore` / `release.keystore.base64` / `keystore-info.txt`，自己留一份 keystore。
3. 按 `keystore-info.txt` 建四个仓库 secret：`ANDROID_KEYSTORE_BASE64`、`ANDROID_KEYSTORE_PASSWORD`、`ANDROID_KEY_ALIAS`、`ANDROID_KEY_PASSWORD`（Settings → Secrets and variables → Actions）。PKCS12 里 **key 口令必须等于 store 口令**（新版 keytool 忽略 `-keypass`），所以 `ANDROID_KEY_PASSWORD` 抄 `ANDROID_KEYSTORE_PASSWORD` 那行的值；填成两样会在 `:app:packageRelease` 炸 `Given final block not properly padded`。
4. Actions → 「打包并发布安卓 APK」→ Run workflow（可填本版改了啥）。产物挂在 Release 上，固定名 `vocab-sprint.apk`，`https://github.com/Ayin-ay/VocabWeb/releases/latest/download/vocab-sprint.apk` 永远指向最新一版。
5. 把那一版 APK 下到 `apk/vocab-sprint.apk`（这个目录不进 git），`npm run stage` 会连着 dist 一起放进发布目录，站点上就有一条 `https://vocab-sprint-yc5z6ejvpmh.qoder.website/vocab-sprint.apk`。`public/app.json` 的 `download` 指的是**站点这条**，不是 GitHub 那条：github.com 在国内经常连不上，而同学点的是 App 里那个下载按钮。GitHub 的 Release 仍然留着，当第二个入口。

签名换了就等于换了另一个应用：覆盖安装会失败，只能卸载重装，而卸载会清掉那台设备上的进度。所以 keystore 丢了必须重新走一遍 1–2，并提前导出一份备份文件。

图标与启动屏由 `python scripts/make-icons.py` 从 `app-assets/icon-master.png` 生成 `android/app/src/main/res` 下的 26 个 PNG 加一个 `values/ic_launcher_background.xml`（主图要改就换主图再跑一次；CI 不重跑这步，产物直接进仓库）。主图是「四块瓷砖 + 浅灰底」的位图，脚本先按饱和度找出色底、再从画布四边做连通域抠成透明——白 V 自己也是低饱和的，但它被深绿块围住、不连通到边缘，所以不会被吃掉。自适应图标的背景层**必须是实色**（现在是站点 chip 选中那层浅绿 `#E4EFE9`）：启动器不会让壁纸透到图标底下，透明像素一律按黑色合成——上一版写成 `#00000000` 就是桌面整块发黑的原因，前景四块瓷砖中间那道缝也是空的，于是黑底贴深绿块几乎看不见。老式 `mipmap-*/ic_launcher.png` 同样要自带底色。前景占画布 **52%**：严格的圆遮罩只保中间 66dp，四块瓷砖按对角线算要缩到 43% 才一点不削，但那样标记在图标里缩成一小坨；52% 让外角超出安全圆约 7dp，削掉的只是瓷砖自带的圆角，再大到 56% 就会把外角切平成梯形。
