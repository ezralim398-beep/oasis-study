import type { ComfortVerse, DailyQuote, WisdomCard } from '../types';
import { DECISION_DECK_1, type RawDecisionTuple } from './decisions/deck1';
import { DECISION_DECK_2 } from './decisions/deck2';
import { DECISION_DECK_3 } from './decisions/deck3';
import { DECISION_DECK_4 } from './decisions/deck4';
import { DECISION_DECK_5 } from './decisions/deck5';

const BASE_WISDOM_CARDS: WisdomCard[] = [
  {
    id: 'w1',
    category: '学术诚信',
    title: '小组作业 AI 洗稿',
    scenario:
      '期末展示前夜，负责核心文献综述的队友直接把一段未经核实的 AI 生成内容粘贴进 PPT，甚至夹杂了捏造的论文引用。另一位队友劝你：“大家都很累，老师不会细查的。”',
    left: {
      label: '先糊弄过关',
      shortHint: '省下通宵精力',
      delta: { principle: -14, empathy: 4, wisdom: -8 },
      outcome: '展示侥幸通过，但提问环节被老师点出引用异常，整组在答辩后都陷入了尴尬的沉默。',
      psychologyNote: '短期回避冲突常带来“道德失调感”，长期会削弱你对自身专业能力的真实自信。',
      verse: '行正直路的，步步安稳；走弯曲道的，必致败露。',
      verseRef: '箴言 10:9',
    },
    right: {
      label: '温和提醒并核查',
      shortHint: '熬夜补齐真实来源',
      delta: { principle: 14, empathy: 4, wisdom: 10 },
      outcome: '你私聊队友体谅他的疲惫，并把核查任务拆成三份一起用一小时改完。最终汇报扎实自然。',
      psychologyNote: '对事严格、对人温和的“建设性坦诚”，既守住了底线，又避免了让队友产生防御羞耻。',
      verse: '诚实人的正直必引导自己；奸诈人的乖僻必毁灭自己。',
      verseRef: '箴言 11:3',
    },
  },
  {
    id: 'w2',
    category: '宿舍关系',
    title: '深夜外放打游戏',
    scenario:
      '明天上午八点有硬核专业课考试，现在已经凌晨一点，室友仍在开麦外放打团战，情绪激动拍桌子。你已经在床上翻来覆去半小时。',
    left: {
      label: '在群里阴阳怪气',
      shortHint: '发条暗讽动态泄愤',
      delta: { principle: -4, empathy: -12, wisdom: -10 },
      outcome: '室友看到后觉得被当众羞辱，不仅没关声音，接下来两周宿舍气氛都降到冰点。',
      psychologyNote: '被动攻击（Passive-aggression）会立刻把“睡眠需求问题”升级为“尊严对抗”。',
      verse: '回答柔和，使怒消退；言语暴戾，触动怒气。',
      verseRef: '箴言 15:1',
    },
    right: {
      label: '当面直接温和沟通',
      shortHint: '表达需求并约定耳机',
      delta: { principle: 8, empathy: 10, wisdom: 12 },
      outcome: '你下床轻声说“明天早八考试实在睡不着，麻烦戴下耳机好吗”，室友愣了一下立刻道歉并调小了音量。',
      psychologyNote: '非暴力沟通的核心是“观察 + 感受 + 具体请求”，清晰表达边界反而赢得尊重。',
      verse: '一句话说得合宜，就如金苹果在银网子里。',
      verseRef: '箴言 25:11',
    },
  },
  {
    id: 'w3',
    category: '情绪与成长',
    title: '朋友圈实习内卷',
    scenario:
      '刷到同班三位同学接连晒出大厂实习 Offer 和高分雅思成绩，而你刚收到一封简历拒信。胸口发闷，突然很想报一堆昂贵且没想清楚的焦虑课程。',
    left: {
      label: '立刻跟风报课',
      shortHint: '花钱买一份心理安慰',
      delta: { principle: -2, empathy: -4, wisdom: -12 },
      outcome: '购物车清空后只安心了十分钟，随后面对根本听不完的录播课更加自责内耗。',
      psychologyNote: '社会比较引发的焦虑常催生“安慰剂式努力”——用消费替代真正有针对性的复盘。',
      verse: '心中安静是肉体的生命；嫉妒是骨中的朽烂。',
      verseRef: '箴言 14:30',
    },
    right: {
      label: '关掉动态拆解简历',
      shortHint: '专注自己的时间表',
      delta: { principle: 6, empathy: 8, wisdom: 14 },
      outcome: '你点赞祝福了朋友，随后收起手机，花了 40 分钟认真复盘自己上一版简历的三个硬伤。',
      psychologyNote: '把“向上比较的羞耻感”转化为“具体的改进动作”，是成长型思维的关键分水岭。',
      verse: '你要保守你心，胜过保守一切，因为一生的果效是由心发出。',
      verseRef: '箴言 4:23',
    },
  },
  {
    id: 'w4',
    category: '公共责任',
    title: '社团经费诱惑',
    scenario:
      '你负责社团百人活动的物资采购，商家私下表示：“可以多开 800 元发票，差额直接微信转你个人，反正学生会财务不会核对单价。”',
    left: {
      label: '收下“辛苦费”',
      shortHint: '觉得自己筹办很累',
      delta: { principle: -18, empathy: -4, wisdom: -10 },
      outcome: '虽然短期多了一笔零花钱，但每次社团复盘财务时你都提心吊胆，害怕被学弟妹发现。',
      psychologyNote: '“道德许可效应”会让人用“我付出了很多”来合理化越界行为，一旦破口很难收手。',
      verse: '不义之财毫无益处；惟有公义能救人脱离死亡。',
      verseRef: '箴言 10:2',
    },
    right: {
      label: '拒绝并要求实报实销',
      shortHint: '把优惠折进公开账单',
      delta: { principle: 16, empathy: 6, wisdom: 10 },
      outcome: '你礼貌谢绝并请商家直接把 800 元优惠减在总价里，为社团省下一笔钱，换来整个团队的绝对信任。',
      psychologyNote: '在小额事务中建立起的透明信用，往往会在未来更重要的机会里成为你的复利资产。',
      verse: '美名胜过大财；恩宠强如金银。',
      verseRef: '箴言 22:1',
    },
  },
  {
    id: 'w5',
    category: '人际边界',
    title: '朋友背后议论',
    scenario:
      '聚餐时，几位熟识的朋友开始绘声绘色地嘲笑另一位不在场同学的穿搭和家庭背景，并转头问你：“你也觉得他挺装的吧？”',
    left: {
      label: '顺势附和吐槽',
      shortHint: '为了显得合群',
      delta: { principle: -10, empathy: -14, wisdom: -6 },
      outcome: '餐桌笑声不断，但散场后你突然意识到：当你不在场时，他们或许也会这样议论你。',
      psychologyNote: '依靠共同贬低第三方维系的亲密感极其脆弱，会悄然降低群体内的心理安全感。',
      verse: '往来传舌的，泄漏密事；心中诚实的，遮隐事情。',
      verseRef: '箴言 11:13',
    },
    right: {
      label: '平和转移话题',
      shortHint: '替对方说句公道话',
      delta: { principle: 10, empathy: 14, wisdom: 10 },
      outcome: '你微笑着说：“其实他上次帮我改代码挺认真的，每个人家境习惯不一样嘛。”桌上安静了两秒，很快聊起了别的话题。',
      psychologyNote: '不必高高在上地说教，一句克制的正向补充就能优雅地终止群体八卦惯性。',
      verse: '火缺了柴就必熄灭；无人传舌，争竞便止息。',
      verseRef: '箴言 26:20',
    },
  },
  {
    id: 'w6',
    category: '友情与原则',
    title: '考前伸手要全套笔记',
    scenario:
      '你整学期坚持早起听课整理的 60 页精华笔记，平时几乎不来上课的同学考前一晚发消息：“江湖救急，把你笔记和往年题整理发我一份呗！”',
    left: {
      label: '直接冷嘲热讽拉黑',
      shortHint: '心里觉得极度不平衡',
      delta: { principle: 2, empathy: -12, wisdom: -8 },
      outcome: '对方觉得你小气难相处，后来在一门必修实验课上你们恰好又被分到了同一组。',
      psychologyNote: '情绪化拒绝容易留下不必要的人际摩擦，实际上你有更从容的中间选项。',
      verse: '好气的人挑启争端；忍怒的人止息纷争。',
      verseRef: '箴言 15:18',
    },
    right: {
      label: '分享核心框架与书目',
      shortHint: '乐于助人也保留边界',
      delta: { principle: 8, empathy: 12, wisdom: 12 },
      outcome: '你发去了章节思维导图和重点页码，并说详细批注自己还在背。既伸了援手，又让他自己动手消化。',
      psychologyNote: '“有边界的慷慨”既保护了自己的劳动尊严，又在输出框架时帮自己复习了一遍。',
      verse: '好施舍的，必得丰裕；滋润人的，必得滋润。',
      verseRef: '箴言 11:25',
    },
  },
  {
    id: 'w7',
    category: '时间管理',
    title: '兼职与学业冲突',
    scenario:
      '一份报酬不错的家教兼职临时要求你每周多加两次晚间排课，但这会直接挤占你准备专业核心竞赛的黄金自习时段。',
    left: {
      label: '全部硬扛下来',
      shortHint: '既想要钱又想要奖',
      delta: { principle: 0, empathy: 2, wisdom: -14 },
      outcome: '连续三周每天睡不到五小时，不仅感冒发烧，竞赛初稿和家教备课双双失水准。',
      psychologyNote: '忽视机会成本与精力上限的“贪多”，往往导致所有战线同时失守。',
      verse: '殷勤筹划的，足致丰裕；行事急躁的，都必缺乏。',
      verseRef: '箴言 21:5',
    },
    right: {
      label: '评估优先级协商排班',
      shortHint: '守住长期核心目标',
      delta: { principle: 8, empathy: 6, wisdom: 14 },
      outcome: '你坦诚说明备赛周期，与家长协商维持原频次，并推荐了一位靠谱的学妹分担加课。',
      psychologyNote: '成熟的自我管理核心不是“塞满日程”，而是清醒地说出“这阶段什么最重要”。',
      verse: '凡事都有定期，天下万务都有定时。',
      verseRef: '传道书 3:1',
    },
  },
  {
    id: 'w8',
    category: '团队协作',
    title: '比赛队友中途摆烂',
    scenario:
      '距离创新大赛截稿只剩四天，负责数据分析的队友连续两天消息不回，朋友圈却在晒旅游照片。你急得焦头烂额。',
    left: {
      label: '默默通宵全包',
      shortHint: '懒得沟通自己干完',
      delta: { principle: -4, empathy: -2, wisdom: -10 },
      outcome: '作品勉强交上去了，但你满腹怨气，而队友甚至以为“一切都很顺利，没我也能拿奖”。',
      psychologyNote: '过度代偿会纵容“社会懈怠（Social Loafing）”，并让自己陷入委屈型倦怠。',
      verse: '铁磨铁，磨出刃来；朋友相感也是如此。',
      verseRef: '箴言 27:17',
    },
    right: {
      label: '电话确认并重划贡献',
      shortHint: '明确截止点与备选方案',
      delta: { principle: 12, empathy: 6, wisdom: 14 },
      outcome: '一通冷静的电话后得知他家里临时有事，你们重新拆解了剩余工作量并如实记录了各自贡献比例。',
      psychologyNote: '先核实事实再做归因，避免“基本归因谬误”，同时用书面分工保护项目底线。',
      verse: '未曾听完先回答的，便是他的愚昧和羞辱。',
      verseRef: '箴言 18:13',
    },
  },
  {
    id: 'w9',
    category: '科研与职场',
    title: '实验室署名争议',
    scenario:
      '你花了半年跑完实验并写了初稿，投稿前师兄提出想把几乎没参与过实验的一位熟人挂在共同二作位置上。',
    left: {
      label: '不敢得罪默默同意',
      shortHint: '怕影响实验室人缘',
      delta: { principle: -14, empathy: 2, wisdom: -8 },
      outcome: '论文录用后你的核心贡献被稀释，且师兄在下一个项目里提出了更过分的要求。',
      psychologyNote: '第一次对原则问题让步，往往会被对方误读为“你的边界是可以随意移动的”。',
      verse: '惧怕人的，陷入网罗；惟有倚靠真理的，必得安稳。',
      verseRef: '箴言 29:25',
    },
    right: {
      label: '整理贡献记录约谈导师',
      shortHint: '用事实与规范沟通',
      delta: { principle: 14, empathy: 4, wisdom: 12 },
      outcome: '你客气而清晰地向师兄和导师展示了实验日志与分工表，最终按国际学术署名规范保留了公平排序。',
      psychologyNote: '用客观文档替代情绪争执，是职场与学术界最有力的自我保护方式。',
      verse: '公道的天平和秤都属真理。',
      verseRef: '箴言 16:11',
    },
  },
  {
    id: 'w10',
    category: '人生选择',
    title: '跨专业转行迷茫',
    scenario:
      '大三了，你越来越确定自己热爱交互设计，而非现在就读的传统工科。但身边人都说“转行沉没成本太高，稳一点吧”。',
    left: {
      label: '立刻裸辞式放弃主课',
      shortHint: '只凭一腔热血冲刺',
      delta: { principle: 2, empathy: 0, wisdom: -12 },
      outcome: '主修课挂科导致毕业压力骤增，焦虑之下连作品集也没法安心打磨。',
      psychologyNote: '激情需要安全垫托举；缺乏验证的“破釜沉舟”常把探索变成恐慌。',
      verse: '愚蒙人是话都信；通达人步步谨慎。',
      verseRef: '箴言 14:15',
    },
    right: {
      label: '稳住底盘做最小作品',
      shortHint: '用 6 周业余实战验证',
      delta: { principle: 6, empathy: 6, wisdom: 16 },
      outcome: '你保住了主修绩点，同时利用周末完成了一个真实校园 App 改版案例并请两位从业学长做了访谈。',
      psychologyNote: '“低成本原型验证”能把抽象的喜欢，变成可评估的真实能力与行业反馈。',
      verse: '不先商议，所谋无效；谋士众多，所谋乃成。',
      verseRef: '箴言 15:22',
    },
  },
  {
    id: 'w11',
    category: '消费观',
    title: '新款设备分期诱惑',
    scenario:
      '刚发布的新款旗舰手机和耳机让你非常心动，平台弹出“12 期免息，每天只需一杯奶茶钱”。但你的旧手机其实还能流畅使用，且生活费刚够收支平衡。',
    left: {
      label: '立刻下单分期',
      shortHint: '先享受再说',
      delta: { principle: -6, empathy: 0, wisdom: -14 },
      outcome: '拆箱的快乐只持续了三天，接下来一整年每个月还款日都要紧巴巴地压缩社交与买书预算。',
      psychologyNote: '“心理账户拆零法”（每天一杯奶茶）会刻意钝化你对总支出的痛感。',
      verse: '富户管辖穷人；欠债的是债主的仆人。',
      verseRef: '箴言 22:7',
    },
    right: {
      label: '设置 7 天冷静期',
      shortHint: '存够全款再决定',
      delta: { principle: 10, empathy: 2, wisdom: 14 },
      outcome: '一周后热度退去，你发现自己真正需要的是换一块电池，省下的钱正好报了暑期调研。',
      psychologyNote: '延迟满足不是剥夺快乐，而是把“冲动多巴胺”替换为“掌控生活的笃定感”。',
      verse: '智慧人家中积蓄宝物膏油；愚昧人随得来随吞下。',
      verseRef: '箴言 21:20',
    },
  },
  {
    id: 'w12',
    category: '公共表达',
    title: '公开演讲突然忘词',
    scenario:
      '在两百人的学院论坛上做主题分享时，翻到关键一页 PPT，你的大脑突然一片空白，冷汗瞬间冒了出来，全场安静地看着你。',
    left: {
      label: '慌乱低头照念逃场',
      shortHint: '事后疯狂自责羞愧',
      delta: { principle: -2, empathy: -6, wisdom: -8 },
      outcome: '你草草结束了发言，接下来三天脑海里反复回放那十秒的卡壳，不敢再报任何展示活动。',
      psychologyNote: '“聚光灯效应”会让我们极度高估观众对自己小失误的关注度与记忆时长。',
      verse: '你在患难之日若胆怯，你的力量就微小。',
      verseRef: '箴言 24:10',
    },
    right: {
      label: '深呼吸坦然停顿三秒',
      shortHint: '用一句幽默重新接上',
      delta: { principle: 8, empathy: 10, wisdom: 14 },
      outcome: '你微笑喝了口水说“这一页太精彩让我自己都看入迷了，给我两秒整理下思路”，台下响起善意的掌声。',
      psychologyNote: '“出丑效应（Pratfall Effect）”表明，真诚而从容地接纳小失误反而会增加亲和力与可信度。',
      verse: '人有见识就不轻易发怒，宽恕人的过失便是自己的荣耀。',
      verseRef: '箴言 19:11',
    },
  },
  {
    id: 'w13',
    category: '家庭沟通',
    title: '毕业去向与父母期待',
    scenario:
      '你希望毕业后先去一线城市闯荡两年积累行业经验，父母却强烈要求你立刻回老家考编，电话里甚至说到“你不听就是不孝”。',
    left: {
      label: '赌气挂断冷战',
      shortHint: '拒绝再聊任何计划',
      delta: { principle: 2, empathy: -14, wisdom: -10 },
      outcome: '双方都在沉默中各自焦虑，父母因为担心你的未知风险反而催得更紧。',
      psychologyNote: '父母强势控制的背后，往往包裹着未被看见的“安全感焦虑”与对你的牵挂。',
      verse: '柔和的舌头能折断骨头。',
      verseRef: '箴言 25:15',
    },
    right: {
      label: '带着可行方案深度谈心',
      shortHint: '共情担忧并约定两年期',
      delta: { principle: 10, empathy: 14, wisdom: 14 },
      outcome: '你先肯定了父母的好意，再拿出一份包含预算、租房、行业前景和“两年复盘节点”的文档，父母终于松口支持你一试。',
      psychologyNote: '成年人的独立不是用叛逆宣告的，而是用可验证的责任感与清晰规划赢得的。',
      verse: '你要听从生你的父亲；你母亲老了，也不可藐视她。',
      verseRef: '箴言 23:22',
    },
  },
  {
    id: 'w14',
    category: '宿舍琐事',
    title: '空调电费分摊纠纷',
    scenario:
      '盛夏电费账单暴涨，有位室友整月几乎都在图书馆和回家住，只回来睡了四晚，大家在群里争论电费到底该均摊还是按天数算。',
    left: {
      label: '坚持绝对平均一分不让',
      shortHint: '按惯例省事',
      delta: { principle: 2, empathy: -12, wisdom: -6 },
      outcome: '虽然每人少出了二十块钱，但那位室友心里有了疙瘩，之后宿舍公共物品采购再也不愿参与。',
      psychologyNote: '在微小金额上寸步不让，往往是在用极高的“关系资本”去换取极低的现金收益。',
      verse: '远离纷争是人的尊荣；愚妄人都爱争闹。',
      verseRef: '箴言 20:3',
    },
    right: {
      label: '提议基础费均摊+按天微调',
      shortHint: '兼顾情理与后续规则',
      delta: { principle: 10, empathy: 14, wisdom: 12 },
      outcome: '你的方案公平又温暖，连那位少住的室友都主动多转了一点请大家喝冰饮，还顺便定下了下学期的宿舍公约。',
      psychologyNote: '把一次性的情绪争执升级为“透明的共同规则”，能彻底消除后续的隐性内耗。',
      verse: '看哪，弟兄和睦同居是何等地善，何等地美！',
      verseRef: '诗篇 133:1',
    },
  },
  {
    id: 'w15',
    category: '公益与初心',
    title: '志愿活动形式主义',
    scenario:
      '参加一次社区助老志愿服务，领队要求大家先把横幅拉好、摆拍半小时精修照用于评优推文，真正留给陪老人聊天教手机的时间只剩十分钟。',
    left: {
      label: '拍完照提前溜走',
      shortHint: '拿到志愿时长就行',
      delta: { principle: -12, empathy: -10, wisdom: -6 },
      outcome: '志愿小时数顺利入账，但走出社区时看到老奶奶还拿着没调好字体的手机，你心里一阵发空。',
      psychologyNote: '当“外在指标”取代“内在意义”（古德哈特定律），善意行为也会让人感到虚无。',
      verse: '你们要小心，不可将善事行在人的面前，故意叫他们看见。',
      verseRef: '马太福音 6:1',
    },
    right: {
      label: '活动后多留半小时陪伴',
      shortHint: '并建议下次优化流程',
      delta: { principle: 12, empathy: 16, wisdom: 8 },
      outcome: '你帮两位老人设好了字体和防诈骗提醒，听他们讲了年轻时的故事；复盘时你的务实建议也被社团采纳。',
      psychologyNote: '真实的微光不需要宏大滤镜，一次真诚的人际连接足以治愈双方的孤独。',
      verse: '你手若有行善的力量，不可推辞，就当向那应得的人施行。',
      verseRef: '箴言 3:27',
    },
  },
  {
    id: 'w16',
    category: '自我觉察',
    title: '熬夜报复性刷手机',
    scenario:
      '白天高效学习了一整天，晚上十一点半躺在床上，明明已经困到眼皮打架，却觉得“今天还没真正属于自己”，忍不住一条接一条刷短视频。',
    left: {
      label: '再刷十分钟（到两点）',
      shortHint: '放任算法接管夜晚',
      delta: { principle: -6, empathy: -4, wisdom: -12 },
      outcome: '放下手机时眼睛干涩、大脑亢奋，第二天上午的自习计划彻底泡汤，陷入新的愧疚循环。',
      psychologyNote: '“报复性熬夜”本质上是白天缺乏自主掌控感与高质量放松的信号，短视频只会越刷越累。',
      verse: '人不制伏自己的心，好像毁坏的城邑没有墙垣。',
      verseRef: '箴言 25:28',
    },
    right: {
      label: '把手机放书桌看十页闲书',
      shortHint: '给自己温和的收尾仪式',
      delta: { principle: 10, empathy: 10, wisdom: 14 },
      outcome: '你在温暖的台灯下读了几页喜欢的散文，十二点前安稳入睡，第二天醒来神清气爽。',
      psychologyNote: '用低刺激、高掌控的“睡前缓冲仪式”替代手机，既满足了“属于自己”，又保护了睡眠。',
      verse: '我必安然躺下睡觉，因为独有你使我安然居住。',
      verseRef: '诗篇 4:8',
    },
  },
];

function tupleToWisdomCard(tuple: RawDecisionTuple, idx: number): WisdomCard {
  const [
    category,
    title,
    scenario,
    aLabel,
    aHint,
    aDelta,
    aOutcome,
    aPsy,
    aVerse,
    aRef,
    bLabel,
    bHint,
    bDelta,
    bOutcome,
    bPsy,
    bVerse,
    bRef,
  ] = tuple;

  const optA = {
    label: aLabel,
    shortHint: aHint,
    delta: {
      principle: aDelta[0] * 3,
      empathy: aDelta[1] * 3,
      wisdom: aDelta[2] * 3,
    },
    outcome: aOutcome,
    psychologyNote: aPsy,
    verse: aVerse,
    verseRef: aRef,
  };

  const optB = {
    label: bLabel,
    shortHint: bHint,
    delta: {
      principle: bDelta[0] * 3,
      empathy: bDelta[1] * 3,
      wisdom: bDelta[2] * 3,
    },
    outcome: bOutcome,
    psychologyNote: bPsy,
    verse: bVerse,
    verseRef: bRef,
  };

  // Alternate left/right placement deterministically so wiser choices are evenly distributed
  const swapSides = idx % 2 === 0;
  return {
    id: `w${BASE_WISDOM_CARDS.length + idx + 1}`,
    category,
    title,
    scenario,
    left: swapSides ? optB : optA,
    right: swapSides ? optA : optB,
  };
}

const EXPANDED_TUPLES: RawDecisionTuple[] = [
  ...DECISION_DECK_1,
  ...DECISION_DECK_2,
  ...DECISION_DECK_3,
  ...DECISION_DECK_4,
  ...DECISION_DECK_5,
];

export const wisdomCards: WisdomCard[] = [
  ...BASE_WISDOM_CARDS,
  ...EXPANDED_TUPLES.map(tupleToWisdomCard),
];

export const comfortVerses: ComfortVerse[] = [
  {
    id: 'cv1',
    tag: '卸下重担',
    text: '凡劳苦担重担的人可以到我这里来，我就使你们得安息。',
    ref: '马太福音 11:28',
  },
  {
    id: 'cv2',
    tag: '不必惊惶',
    text: '你不要害怕，因为我与你同在；不要惊惶，我必坚固你，我必帮助你。',
    ref: '以赛亚书 41:10',
  },
  {
    id: 'cv3',
    tag: '明天自有安排',
    text: '所以，不要为明天忧虑，因为明天自有明天的忧虑；一天的难处一天当就够了。',
    ref: '马太福音 6:34',
  },
  {
    id: 'cv4',
    tag: '流泪撒种',
    text: '流泪撒种的，必欢呼收割！',
    ref: '诗篇 126:5',
  },
  {
    id: 'cv5',
    tag: '重新得力',
    text: '但那等候仰望的必从新得力，他们必如鹰展翅上腾；奔跑却不困倦，行走却不疲乏。',
    ref: '以赛亚书 40:31',
  },
  {
    id: 'cv6',
    tag: '黑夜与清晨',
    text: '一宿虽然有哭泣，早晨便必欢呼。',
    ref: '诗篇 30:5',
  },
  {
    id: 'cv7',
    tag: '微小不放弃',
    text: '压伤的芦苇，他不折断；将残的灯火，他不吹灭。',
    ref: '以赛亚书 42:3',
  },
  {
    id: 'cv8',
    tag: '同行之友',
    text: '两个人总比一个人好，若是跌倒，这人可以扶起他的同伴。',
    ref: '传道书 4:9-10',
  },
];

export const dailyQuotes: DailyQuote[] = [
  {
    id: 1,
    title: '关于专注',
    quote: '我现在办理大工，不能下去。',
    ref: '尼希米记 6:3',
    modernNote: '学会礼貌地对无关干扰说不，把最清醒的时间留给真正重要的事。',
  },
  {
    id: 2,
    title: '关于内心秩序',
    quote: '你要保守你心，胜过保守一切，因为一生的果效是由心发出。',
    ref: '箴言 4:23',
    modernNote: '外在的日程再满，也别忘了每天留十分钟校准自己的内在状态。',
  },
  {
    id: 3,
    title: '关于节奏',
    quote: '凡事都有定期，天下万务都有定时。',
    ref: '传道书 3:1',
    modernNote: '不必拿别人的花期焦虑自己的根系，深耕的季节自有它的回响。',
  },
  {
    id: 4,
    title: '关于沟通',
    quote: '回答柔和，使怒消退；言语暴戾，触动怒气。',
    ref: '箴言 15:1',
    modernNote: '温柔不是软弱，而是在情绪涌起时依然握紧方向盘的能力。',
  },
  {
    id: 5,
    title: '关于当下',
    quote: '不要为明天忧虑；一天的难处一天当就够了。',
    ref: '马太福音 6:34',
    modernNote: '把宏大的未来折叠回今天，走稳脚下这一步就是最大的远见。',
  },
  {
    id: 6,
    title: '关于同行',
    quote: '铁磨铁，磨出刃来；朋友相感也是如此。',
    ref: '箴言 27:17',
    modernNote: '好的自习伙伴不是制造焦虑的对手，而是彼此照亮的同行者。',
  },
  {
    id: 7,
    title: '关于希望',
    quote: '一宿虽然有哭泣，早晨便必欢呼。',
    ref: '诗篇 30:5',
    modernNote: '低谷只是漫长旅途里的一个夜晚，天亮前请先好好照顾自己。',
  },
];
