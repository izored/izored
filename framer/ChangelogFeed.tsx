// Framer Code Component — paste into Framer's "Code" component editor
// Fetches CHANGELOG.json from raw GitHub and renders entries.
// Made by Izored — https://dev.izo.red
// v1.7.2

import { addPropertyControls, ControlType } from "framer"
import { useEffect, useState } from "react"

const RAW_URL =
    "https://raw.githubusercontent.com/izored/izored/main/CHANGELOG.json"

const TYPE_CONFIG: Record<
    string,
    { color: string; bg: string; emoji: string }
> = {
    launch: { color: "#42C781", bg: "#4ADE8022", emoji: "🚀" },
    update: { color: "#60A5FA", bg: "#60A5FA22", emoji: "✨" },
    fix: { color: "#FB923C", bg: "#FB923C22", emoji: "🔧" },
    docs: { color: "#2DB3A6", bg: "#2DB3A622", emoji: "📚" },
    experiment: { color: "#C084FC", bg: "#C084FC22", emoji: "🧪" },
    meta: { color: "#888888", bg: "#88888822", emoji: "📝" },
}

const DEFAULT_TYPE = { color: "#888888", bg: "#88888822", emoji: "📦" }

type Entry = {
    id: string
    date: string
    version: string | null
    emoji: string | null
    title: string
    description: string
    type: string
    tags: string[]
    project: string | null
    projectUrl: string | null
    releaseUrl: string | null
}

type Props = {
    filterType: string
    filterProject: string
    maxEntries: number
    showDate: boolean
    showType: boolean
    showProject: boolean
    showVersion: boolean
    showEmoji: boolean
    textColor: string
    mutedColor: string
    cardBackground: string
    gap: number
    font: string
    previewRows: number
}

function renderInline(text: string, textColor: string) {
    const segments = text.split("`")
    return segments.map((seg, i) =>
        i % 2 === 1 ? (
            <code
                key={i}
                style={{
                    fontFamily: "monospace",
                    fontSize: "0.92em",
                    background: "rgba(0,0,0,0.06)",
                    borderRadius: 3,
                    padding: "1px 5px",
                    color: textColor,
                }}
            >
                {seg}
            </code>
        ) : (
            <span key={i}>{seg}</span>
        )
    )
}

function renderDescription(raw: string, textColor: string, mutedColor: string) {
    const lines = raw.split("\n")
    const nodes: React.ReactNode[] = []
    let headingCount = 0

    lines.forEach((line, i) => {
        if (!line.trim()) {
            return
        } else if (line.startsWith("## ")) {
            const isFirst = headingCount === 0
            headingCount++
            nodes.push(
                <div
                    key={`h${i}`}
                    style={{
                        fontSize: 12,
                        fontWeight: 800,
                        letterSpacing: "0.0em",
                        textTransform: "uppercase",
                        color: mutedColor,
                        marginTop: isFirst ? 4 : 16,
                        marginBottom: 6,
                        paddingTop: isFirst ? 0 : 12,
                        borderTop: isFirst
                            ? "none"
                            : "1px solid rgba(0,0,0,0.07)",
                    }}
                >
                    {line.replace(/^## /, "")}
                </div>
            )
        } else if (line.trimStart().startsWith("•")) {
            const content = line.trimStart().replace(/^•\s*/, "")
            nodes.push(
                <div
                    key={i}
                    style={{
                        display: "flex",
                        gap: 6,
                        alignItems: "flex-start",
                        paddingLeft: 8,
                    }}
                >
                    <span
                        style={{
                            color: mutedColor,
                            flexShrink: 0,
                            marginTop: 3,
                            fontSize: 9,
                            opacity: 0.5,
                        }}
                    >
                        •
                    </span>
                    <span
                        style={{
                            color: mutedColor,
                            fontSize: 12,
                            lineHeight: 1.6,
                        }}
                    >
                        {renderInline(content, textColor)}
                    </span>
                </div>
            )
        } else {
            nodes.push(
                <div
                    key={i}
                    style={{ color: mutedColor, fontSize: 12, lineHeight: 1.6 }}
                >
                    {renderInline(line, textColor)}
                </div>
            )
        }
    })

    return nodes
}

// Long release notes collapse to the first rows, with a toggle for the rest.
// Without it one big release (Game Hub v1.1.0 is 14k characters) fills the page.
function Description({
    raw,
    textColor,
    mutedColor,
    limit,
}: {
    raw: string
    textColor: string
    mutedColor: string
    limit: number
}) {
    const [open, setOpen] = useState(false)
    const nodes = renderDescription(raw, textColor, mutedColor)
    const long = limit > 0 && nodes.length > limit
    // Never end the preview on a section heading with nothing under it.
    let cut = limit
    while (cut > 1 && String((nodes[cut - 1] as any)?.key).startsWith("h")) cut--
    return (
        <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
            {long && !open ? nodes.slice(0, cut) : nodes}
            {long && (
                <button
                    type="button"
                    onClick={() => setOpen(!open)}
                    aria-expanded={open}
                    style={{
                        alignSelf: "flex-start",
                        marginTop: 6,
                        background: "none",
                        border: "none",
                        padding: 0,
                        cursor: "pointer",
                        fontFamily: "inherit",
                        fontSize: 12,
                        fontWeight: 600,
                        color: textColor,
                    }}
                >
                    {open ? "Show less" : "Read the full notes"}
                </button>
            )}
        </div>
    )
}

// The app's own name, taken from the release title ("Game Hub v1.1.0 ..."),
// so the label reads Game Hub rather than the repo slug gamehub.
function appName(entry: Entry) {
    const m = entry.title.match(/^(.+?)\s+v?\d+\.\d+/)
    return m ? m[1] : entry.project
}

export default function ChangelogFeed({
    filterType = "",
    filterProject = "",
    maxEntries = 10,
    showDate = true,
    showType = true,
    showProject = true,
    showVersion = true,
    showEmoji = true,
    textColor = "#111111",
    mutedColor = "#666666",
    cardBackground = "rgb(237,237,237)",
    gap = 20,
    font = "inherit",
    previewRows = 8,
}: Props) {
    const [entries, setEntries] = useState<Entry[]>([])
    const [error, setError] = useState(false)
    const [loaded, setLoaded] = useState(false)
    // How many entries are drawn. Starts at Max entries, and each click on
    // Show older releases adds that many again. All entries are already
    // loaded; this only limits how many are drawn at once.
    const [shown, setShown] = useState(maxEntries)

    useEffect(() => {
        let alive = true
        let timer: ReturnType<typeof setTimeout> | undefined
        const load = (attempt: number) =>
            fetch(`${RAW_URL}?_=${Date.now()}`)
                .then((r) => {
                    if (!r.ok) throw new Error(String(r.status))
                    return r.json()
                })
                .then((data) => {
                    if (!alive) return
                    setEntries(data.changelog ?? [])
                    setLoaded(true)
                })
                .catch(() => {
                    if (!alive) return
                    // One retry: a single network blip should not blank the tab.
                    if (attempt === 0) timer = setTimeout(() => load(1), 2000)
                    else setError(true)
                })
        load(0)
        return () => {
            alive = false
            if (timer) clearTimeout(timer)
        }
    }, [])

    const filtered = entries
        .filter((e) => !filterType || e.type === filterType)
        .filter((e) => !filterProject || e.project === filterProject)
    const visible = filtered.slice(0, shown)
    const remaining = filtered.length - visible.length

    if (error) {
        return (
            <div style={{ color: mutedColor, fontFamily: font, fontSize: 13 }}>
                Failed to load changelog.
            </div>
        )
    }

    if (!loaded) {
        return (
            <div style={{ color: mutedColor, fontFamily: font, fontSize: 13 }}>
                Loading the latest releases...
            </div>
        )
    }

    return (
        <div style={{ fontFamily: font, width: "100%" }}>
        <div style={{ position: "relative", width: "100%" }}>
            {/* Timeline line */}
            <div
                style={{
                    position: "absolute",
                    left: 9,
                    top: 20,
                    bottom: 20,
                    width: 2,
                    background: "rgba(0,0,0,0.1)",
                    borderRadius: 2,
                }}
            />

            {visible.map((entry, idx) => {
                const tc = TYPE_CONFIG[entry.type] ?? DEFAULT_TYPE
                const icon = entry.emoji || tc.emoji

                return (
                    <div
                        key={entry.id}
                        style={{
                            display: "flex",
                            gap: 16,
                            alignItems: "flex-start",
                            marginBottom: idx < visible.length - 1 ? gap : 0,
                        }}
                    >
                        {/* Dot */}
                        <div
                            style={{
                                width: 20,
                                flexShrink: 0,
                                display: "flex",
                                justifyContent: "center",
                                paddingTop: 16,
                            }}
                        >
                            <div
                                style={{
                                    width: 10,
                                    height: 10,
                                    borderRadius: "50%",
                                    background: tc.color,
                                    boxShadow: `0 0 0 3px ${tc.bg}`,
                                    flexShrink: 0,
                                }}
                            />
                        </div>

                        {/* Card */}
                        <div
                            style={{
                                flex: 1,
                                background: cardBackground,
                                border: "none",
                                borderRadius: 20,
                                padding: "14px 16px",
                                display: "flex",
                                flexDirection: "column",
                                gap: 8,
                            }}
                        >
                            {/* Meta row */}
                            <div
                                style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 8,
                                    flexWrap: "wrap",
                                }}
                            >
                                {showType && (
                                    <span
                                        style={{
                                            fontSize: 10,
                                            fontWeight: 700,
                                            letterSpacing: "0.08em",
                                            textTransform: "uppercase",
                                            color: tc.color,
                                            background: tc.bg,
                                            borderRadius: 4,
                                            padding: "2px 7px",
                                        }}
                                    >
                                        {entry.type}
                                    </span>
                                )}
                                {showEmoji && (
                                    <span
                                        style={{ fontSize: 15, lineHeight: 1 }}
                                    >
                                        {icon}
                                    </span>
                                )}
                                {showProject && entry.project && (
                                    <a
                                        href={entry.projectUrl ?? undefined}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onMouseEnter={(e) => {
                                            e.currentTarget.style.color =
                                                tc.color
                                        }}
                                        onMouseLeave={(e) => {
                                            e.currentTarget.style.color =
                                                mutedColor
                                        }}
                                        style={{
                                            fontSize: 13,
                                            color: mutedColor,
                                            textDecoration: "none",
                                            fontWeight: 700,
                                        }}
                                    >
                                        {appName(entry)}
                                    </a>
                                )}
                                {showVersion && entry.version && (
                                    <a
                                        href={entry.releaseUrl ?? undefined}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        style={{
                                            fontSize: 11,
                                            color: mutedColor,
                                            textDecoration: "none",
                                            opacity: 0.55,
                                        }}
                                    >
                                        {entry.version}
                                    </a>
                                )}
                                {showDate && (
                                    <span
                                        style={{
                                            fontSize: 10,
                                            color: mutedColor,
                                            marginLeft: "auto",
                                            opacity: 0.55,
                                        }}
                                    >
                                        {entry.date}
                                    </span>
                                )}
                            </div>

                            {/* Title */}
                            {(() => {
                                const parts = entry.title.split(" — ")
                                const main =
                                    parts[0].charAt(0).toUpperCase() +
                                    parts[0].slice(1)
                                const sub = parts.slice(1).join(" — ")
                                return (
                                    <a
                                        href={
                                            entry.releaseUrl ??
                                            entry.projectUrl ??
                                            undefined
                                        }
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        style={{
                                            textDecoration: "none",
                                            display: "flex",
                                            flexDirection: "column",
                                            gap: 2,
                                        }}
                                    >
                                        <span
                                            style={{
                                                fontSize: 15,
                                                fontWeight: 600,
                                                color: textColor,
                                                lineHeight: 1.3,
                                            }}
                                        >
                                            {main}
                                        </span>
                                        {sub && (
                                            <span
                                                style={{
                                                    fontSize: 12,
                                                    fontWeight: 400,
                                                    color: mutedColor,
                                                    lineHeight: 1.4,
                                                    opacity: 0.8,
                                                }}
                                            >
                                                {sub}
                                            </span>
                                        )}
                                    </a>
                                )
                            })()}

                            {/* Description */}
                            <Description
                                raw={entry.description}
                                textColor={textColor}
                                mutedColor={mutedColor}
                                limit={previewRows}
                            />
                        </div>
                    </div>
                )
            })}
        </div>
            {remaining > 0 && (
                <button
                    type="button"
                    onClick={() => setShown((n) => n + Math.max(1, maxEntries))}
                    style={{
                        marginTop: gap,
                        marginLeft: 36,
                        background: cardBackground,
                        border: "none",
                        borderRadius: 999,
                        padding: "10px 18px",
                        cursor: "pointer",
                        fontFamily: "inherit",
                        fontSize: 13,
                        fontWeight: 600,
                        color: textColor,
                    }}
                >
                    Show older releases ({remaining} more)
                </button>
            )}
        </div>
    )
}

addPropertyControls(ChangelogFeed, {
    filterType: {
        type: ControlType.String,
        title: "Filter type",
        defaultValue: "",
        placeholder: "launch / update / fix / docs / meta",
    },
    filterProject: {
        type: ControlType.String,
        title: "Filter project",
        defaultValue: "",
        placeholder: "OpenMemo",
    },
    maxEntries: {
        type: ControlType.Number,
        title: "Max entries",
        description: "Entries shown first. Show older releases adds this many each click.",
        defaultValue: 10,
        min: 1,
        max: 50,
        step: 1,
    },
    showDate: {
        type: ControlType.Boolean,
        title: "Show date",
        defaultValue: true,
    },
    showType: {
        type: ControlType.Boolean,
        title: "Show type pill",
        defaultValue: true,
    },
    showProject: {
        type: ControlType.Boolean,
        title: "Show project",
        defaultValue: true,
    },
    showVersion: {
        type: ControlType.Boolean,
        title: "Show version",
        defaultValue: true,
    },
    showEmoji: {
        type: ControlType.Boolean,
        title: "Show emoji",
        defaultValue: true,
    },
    textColor: {
        type: ControlType.Color,
        title: "Text color",
        defaultValue: "#111111",
    },
    mutedColor: {
        type: ControlType.Color,
        title: "Muted color",
        defaultValue: "#666666",
    },
    cardBackground: {
        type: ControlType.Color,
        title: "Card background",
        defaultValue: "rgb(237,237,237)",
    },
    gap: {
        type: ControlType.Number,
        title: "Gap",
        defaultValue: 20,
        min: 8,
        max: 64,
        step: 4,
    },
    font: {
        type: ControlType.String,
        title: "Font family",
        defaultValue: "inherit",
    },
    previewRows: {
        type: ControlType.Number,
        title: "Preview rows",
        description: "Rows of notes shown before Read the full notes. 0 shows everything.",
        defaultValue: 8,
        min: 0,
        max: 60,
        step: 1,
    },
})
