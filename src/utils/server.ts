import { getCollection, type CollectionEntry, type CollectionKey } from 'astro:content'

type Collections = CollectionEntry<CollectionKey>[]

function compareCollectionIds(a: Collections[number], b: Collections[number]) {
  return a.id.localeCompare(b.id, 'en', { numeric: true, sensitivity: 'base' })
}

export interface SidebarCollection {
  key: string
  title: string
  description: string
  href: string
  category: string
  updated: Date
  tags: string[]
  coverImage?: CollectionEntry<'blog'>['data']['heroImage']
  count: number
}

export const prod = import.meta.env.PROD
const buildCollections = new Map<CollectionKey, Promise<Collections>>()

/** Note: this function filters out draft posts based on the environment */
export async function getBlogCollection(contentType: CollectionKey = 'blog') {
  const load = () =>
    getCollection(contentType, ({ data }: CollectionEntry<typeof contentType>) => {
      return prod ? !data.draft : true
    })

  // The glob loader recreates entries and resolves image metadata on every getCollection call.
  // A static build can share that work; development always reads fresh content for live edits.
  if (!prod) return load()
  let pending = buildCollections.get(contentType)
  if (!pending) {
    pending = load().catch((error) => {
      buildCollections.delete(contentType)
      throw error
    })
    buildCollections.set(contentType, pending)
  }

  // Callers sort their own arrays. Never expose the cached array to an in-place sort.
  return [...(await pending)]
}

/**
 * Get English blog collection with fallback to Chinese version
 * If an English version (index-en.md) doesn't exist, use the Chinese version (index.md)
 */
export async function getBlogCollectionEn(contentType: CollectionKey = 'blogEn') {
  // Get all English versions
  const englishPosts = await getBlogCollection(contentType)

  // Transform English post IDs from "anygrasp/index-en" to "anygrasp"
  const transformedEnglishPosts = englishPosts.map((post) => ({
    ...post,
    id: post.id.replace(/\/index-en$/, '')
  }))

  // Get all Chinese versions
  const chinesePosts = await getBlogCollection('blog')

  // Create a map of English posts by their slug (folder name)
  const englishPostSlugs = new Set(
    transformedEnglishPosts.map((post) => {
      // Extract folder name from id: "anygrasp/index.md" -> "anygrasp"
      const match = post.id.match(/^(.+?)\/index\.(md|mdx)$/)
      return match ? match[1] : post.id
    })
  )

  // Add Chinese posts that don't have English versions
  const fallbackPosts = chinesePosts
    .filter((post) => {
      // Extract folder name from id: "anygrasp/index.md" -> "anygrasp"
      const match = post.id.match(/^(.+?)\/index\.(md|mdx)$/)
      const slug = match ? match[1] : post.id
      return !englishPostSlugs.has(slug)
    })
    .map((post) => post as CollectionEntry<'blogEn'>)

  // Combine English posts and fallback Chinese posts
  return [...transformedEnglishPosts, ...fallbackPosts]
}

function getYearFromCollection<T extends CollectionKey>(
  collection: CollectionEntry<T>
): number | undefined {
  const dateStr = collection.data.updatedDate ?? collection.data.publishDate
  return dateStr ? new Date(dateStr).getFullYear() : undefined
}
export function groupCollectionsByYear<T extends CollectionKey>(
  collections: Collections
): [number, CollectionEntry<T>[]][] {
  const collectionsByYear = collections.reduce((acc, collection) => {
    const year = getYearFromCollection(collection)
    if (year !== undefined) {
      if (!acc.has(year)) {
        acc.set(year, [])
      }
      acc.get(year)!.push(collection)
    }
    return acc
  }, new Map<number, Collections>())

  return Array.from(
    collectionsByYear.entries() as IterableIterator<[number, CollectionEntry<T>[]]>
  ).sort((a, b) => b[0] - a[0])
}

export function sortMDByDate(collections: Collections): Collections {
  return collections.sort((a, b) => {
    const aUpdatedDate = a.data.updatedDate ? new Date(a.data.updatedDate).valueOf() : 0
    const bUpdatedDate = b.data.updatedDate ? new Date(b.data.updatedDate).valueOf() : 0
    if (aUpdatedDate !== bUpdatedDate) {
      return bUpdatedDate - aUpdatedDate
    }
    const aPublishDate = a.data.publishDate ? new Date(a.data.publishDate).valueOf() : 0
    const bPublishDate = b.data.publishDate ? new Date(b.data.publishDate).valueOf() : 0
    if (aPublishDate !== bPublishDate) {
      return bPublishDate - aPublishDate
    }
    return compareCollectionIds(b, a)
  })
}

export function sortMDByDateAsc(collections: Collections): Collections {
  return collections.sort((a, b) => {
    const aUpdatedDate = a.data.updatedDate ? new Date(a.data.updatedDate).valueOf() : 0
    const bUpdatedDate = b.data.updatedDate ? new Date(b.data.updatedDate).valueOf() : 0
    if (aUpdatedDate !== bUpdatedDate) {
      return aUpdatedDate - bUpdatedDate
    }
    const aPublishDate = a.data.publishDate ? new Date(a.data.publishDate).valueOf() : 0
    const bPublishDate = b.data.publishDate ? new Date(b.data.publishDate).valueOf() : 0
    if (aPublishDate !== bPublishDate) {
      return aPublishDate - bPublishDate
    }
    return compareCollectionIds(a, b)
  })
}

/** Note: This function doesn't filter draft posts, pass it the result of getAllPosts above to do so. */
export function getAllTags(collections: Collections) {
  return collections.flatMap((collection) => [...collection.data.tags])
}

/** Note: This function doesn't filter draft posts, pass it the result of getAllPosts above to do so. */
export function getUniqueTags(collections: Collections) {
  return [...new Set(getAllTags(collections))]
}

/** Note: This function doesn't filter draft posts, pass it the result of getAllPosts above to do so. */
export function getUniqueTagsWithCount(collections: Collections): [string, number][] {
  return [
    ...getAllTags(collections).reduce(
      (acc, t) => acc.set(t, (acc.get(t) || 0) + 1),
      new Map<string, number>()
    )
  ].sort((a, b) => b[1] - a[1])
}

/**
 * Return the most frequently used tags, ordered by usage count.
 * A limit keeps compact tag lists (such as sidebars) from growing with the archive.
 */
export function getPopularTags(collections: Collections, limit = 8): string[] {
  return getUniqueTagsWithCount(collections)
    .slice(0, limit)
    .map(([tag]) => tag)
}

/** Note: This function doesn't filter draft posts, pass it the result of getAllPosts above to do so. */
export function getAllCategories(collections: Collections) {
  return collections
    .map((collection) => collection.data.category)
    .filter((category): category is string => category !== undefined)
}

/** Note: This function doesn't filter draft posts, pass it the result of getAllPosts above to do so. */
export function getUniqueCategories(collections: Collections) {
  return [...new Set(getAllCategories(collections))]
}

/** Note: This function doesn't filter draft posts, pass it the result of getAllPosts above to do so. */
export function getUniqueCategoriesWithCount(collections: Collections): [string, number][] {
  return [
    ...getAllCategories(collections).reduce(
      (acc, c) => acc.set(c, (acc.get(c) || 0) + 1),
      new Map<string, number>()
    )
  ].sort((a, b) => b[1] - a[1])
}

/** Filter collections by category */
export function getCollectionsByCategory(collections: Collections, category: string) {
  return collections.filter((collection) => collection.data.category === category)
}

export const sections = [
  { slug: 'research', zh: '科研', en: 'Research' },
  { slug: 'tech', zh: '技术', en: 'Technical' },
  { slug: 'daily', zh: '学习', en: 'Learning' },
  { slug: 'game', zh: '游戏', en: 'Games' },
  { slug: 'journal', zh: '月记', en: 'Journal' },
  { slug: 'other', zh: '其他', en: 'Other' }
]

type Series = {
  key: string
  category: string
  prefixes: string[]
  title: { zh: string; en: string }
  description: { zh: string; en: string }
}

const series: Series[] = [
  {
    category: 'research',
    key: 'vla-topics',
    prefixes: ['vla-'],
    title: { zh: 'VLA 专题与思考', en: 'VLA Perspectives' },
    description: {
      zh: '从多篇论文出发，梳理视觉语言动作模型的技术路线。',
      en: 'Comparative studies of vision-language-action models.'
    }
  },
  {
    category: 'research',
    key: 'paper-deep-dive',
    title: {
      zh: 'Paper Deep Dive',
      en: 'Paper Deep Dive'
    },
    description: {
      zh: '具身智能论文精读系列',
      en: 'Embodied AI paper deep dive series'
    },
    prefixes: ['paper-deep-dive-']
  },
  {
    category: 'research',
    key: 'embodied-benchmarks',
    title: {
      zh: '具身智能 Benchmark',
      en: 'Embodied AI Benchmarks'
    },
    description: {
      zh: '具身智能 Benchmark 的任务、数据与模型评测指南',
      en: 'Tasks, datasets, and model evaluation guides for embodied AI benchmarks'
    },
    prefixes: ['embodied-benchmark-']
  },
  {
    category: 'tech',
    key: 'piper-infra',
    title: {
      zh: 'Piper Infra：从硬件接入到可复现实验',
      en: 'Piper Infra: From Hardware to Reproducible Experiments'
    },
    description: {
      zh: 'Piper 单臂、夹爪与手部 D435 的接入、控制、标定与实验记录',
      en: 'Connectivity, control, calibration, and experiment records for a Piper arm and hand camera'
    },
    prefixes: ['piper-infra-']
  },
  {
    category: 'daily',
    key: 'robotic-grasp-detection',
    title: {
      zh: 'Robotic Grasp Detection 技术笔记',
      en: 'Robotic Grasp Detection Notes'
    },
    description: {
      zh: '平行夹爪抓取检测的几何、表示、数据、语义与执行',
      en: 'Geometry, representations, data, semantics, and execution for parallel-jaw grasp detection'
    },
    prefixes: ['robotic-grasp-detection-']
  },
  {
    category: 'research',
    key: 'embodied-paper-reading',
    prefixes: ['paper-reading-eba'],
    title: { zh: '具身智能', en: 'Embodied AI' },
    description: {
      zh: '从机器人感知到操作策略的论文阅读笔记。',
      en: 'Papers on robot perception and manipulation.'
    }
  },
  {
    category: 'research',
    key: 'multimodal',
    prefixes: ['paper-reading-vlm', 'paper-reading-mllm', 'paper-reading-umllm'],
    title: { zh: '视觉语言与多模态', en: 'Vision & Multimodality' },
    description: {
      zh: 'VLM、多模态大模型与统一理解生成模型。',
      en: 'VLMs, multimodal LLMs and unified generation.'
    }
  },
  {
    category: 'research',
    key: 'vision-methods',
    prefixes: ['paper-reading-cv', 'paper-reading-bm'],
    title: { zh: '计算机视觉与基础方法', en: 'Computer Vision & Foundations' },
    description: {
      zh: '视觉模型与机器学习基础方法的论文笔记。',
      en: 'Visual models and core machine learning methods.'
    }
  },
  {
    category: 'research',
    key: 'language-models',
    prefixes: ['paper-reading-llm'],
    title: { zh: '大语言模型', en: 'Large Language Models' },
    description: {
      zh: '语言模型的架构、训练与推理。',
      en: 'Notes on language model architecture, training and inference.'
    }
  },
  {
    category: 'research',
    key: 'marl',
    prefixes: ['paper-reading-marl'],
    title: { zh: '多智能体强化学习', en: 'Multi-Agent RL' },
    description: {
      zh: '多智能体强化学习方向的论文精读。',
      en: 'Close readings of multi-agent RL papers.'
    }
  },
  {
    category: 'tech',
    key: 'vibe-coding',
    prefixes: ['vibe-coding-'],
    title: { zh: 'AI 编程工具', en: 'AI Coding Tools' },
    description: {
      zh: '从 Windows 环境配置到 Claude、Codex 和 Gemini CLI。',
      en: 'Set up and use Claude, Codex and Gemini CLI.'
    }
  },
  {
    category: 'tech',
    key: 'remote-development',
    prefixes: ['openssh-', 'vscode-ssh-', 'scp-', 'tmux-', 'rustdesk-'],
    title: { zh: '远程开发', en: 'Remote Development' },
    description: {
      zh: 'SSH 连接、文件传输、会话管理与远程桌面。',
      en: 'SSH, file transfers, persistent sessions and remote desktops.'
    }
  },
  {
    category: 'tech',
    key: 'linux-workspace',
    prefixes: ['linux-', 'matlab-', 'vim-'],
    title: { zh: 'Linux 环境与工具', en: 'Linux Workspace' },
    description: {
      zh: '配置深度学习环境、代理、MATLAB 和 Vim。',
      en: 'Deep learning environments, proxies, MATLAB and Vim.'
    }
  },
  {
    category: 'tech',
    key: 'git-workflow',
    prefixes: ['github-', 'shared-server-git-', 'upload-project-to-github', 'git-'],
    title: { zh: 'Git 与 GitHub', en: 'Git & GitHub' },
    description: {
      zh: '从本地认证、首次推送到共享服务器上的版本管理。',
      en: 'Authentication, first pushes and shared-server workflows.'
    }
  },
  {
    category: 'daily',
    key: 'rl-notes',
    prefixes: ['rl-note-'],
    title: { zh: '强化学习笔记', en: 'Reinforcement Learning' },
    description: {
      zh: '从入门到 Actor-Critic、多智能体算法与 GRPO。',
      en: 'From the basics to actor-critic, multi-agent methods and GRPO.'
    }
  },
  {
    category: 'game',
    key: 'galgame-rating',
    prefixes: ['galgame-'],
    title: { zh: 'Galgame 简评', en: 'Galgame Reviews' },
    description: { zh: '视觉小说游玩记录与短评。', en: 'Visual novel playthroughs and reviews.' }
  },
  {
    category: 'game',
    key: 'sts-guide',
    prefixes: ['sts-'],
    title: { zh: '杀戮尖塔攻略', en: 'Slay the Spire' },
    description: {
      zh: '从静默猎手的卡牌评价聊到构筑思路。',
      en: 'Silent card ratings and deck building.'
    }
  }
]

// Keep new posts visible even before a dedicated series is added.
const rules = [
  ...series,
  ...sections.map(({ slug, zh, en }) => ({
    category: slug,
    key: slug + '-notes',
    prefixes: [],
    title: { zh: zh + '杂记', en: en + ' Notes' },
    description: { zh: '尚未独立成系列的文章。', en: 'Standalone posts in this section.' }
  }))
]

export function seriesFor(post: Collections[number]) {
  const category = sections.find((section) => section.slug === post.data.category)?.slug ?? 'other'
  return rules.find(
    (rule) =>
      rule.category === category &&
      (!rule.prefixes.length || rule.prefixes.some((prefix) => post.id.startsWith(prefix)))
  )!
}

export function getSidebarCollections(
  posts: Collections,
  locale: 'zh' | 'en'
): SidebarCollection[] {
  const base = locale === 'en' ? '/en' : ''
  return rules.flatMap((rule) => {
    const members = getCollectionPostsByKey(posts, rule.key)
    if (!members.length) return []
    const coverImage = sortMDByDateAsc(members).find((post) => post.data.heroImage)?.data.heroImage
    const latest = Math.max(...members.map(({ data }) => +(data.updatedDate ?? data.publishDate)))
    return [
      {
        key: rule.key,
        category: rule.category,
        title: rule.title[locale],
        description: rule.description[locale],
        href: `${base}/collection/${rule.key}`,
        coverImage,
        updated: new Date(latest),
        tags: getPopularTags(members, 3),
        count: members.length
      }
    ]
  })
}

export function getCollectionPostsByKey<T extends CollectionKey>(
  collections: CollectionEntry<T>[],
  key: string
) {
  return collections.filter((post) => seriesFor(post).key === key)
}
