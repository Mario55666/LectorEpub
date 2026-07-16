import { useState, useEffect, useRef } from 'react'
import { Menu, Settings, ChevronLeft, ChevronRight, Maximize, Minimize, Sparkles } from 'lucide-react'
import Reader from './components/Reader'
import Sidebar from './components/Sidebar'
import SettingsPanel from './components/SettingsPanel'
import Library from './components/Library'
import { db } from './firebase'
import { doc, getDoc, setDoc } from 'firebase/firestore'
import { LocalBook } from './localDb'
import { saveReadingState, getReadingState } from './bookmarkManager'

interface ReaderSettings {
    theme: 'white' | 'sepia' | 'dark'
    fontSize: number
    fontFamily: 'sans' | 'serif' | 'mono'
    lineHeight: number
}

const DEFAULT_SETTINGS: ReaderSettings = {
    theme: 'white',
    fontSize: 18,
    fontFamily: 'serif',
    lineHeight: 1.5,
}

function App() {
    const [view, setView] = useState<'library' | 'reader'>('library')
    const [currentBook, setCurrentBook] = useState<LocalBook | null>(null)
    const [fileData, setFileData] = useState<ArrayBuffer | null>(null)
    const [toc, setToc] = useState<any[]>([])
    const [location, setLocation] = useState<string | null>(null)
    const [progress, setProgress] = useState(0)
    const [chapterInfo, setChapterInfo] = useState<{ label: string, progress: number } | null>(null)
    const [isSidebarOpen, setIsSidebarOpen] = useState(false)
    const [isSettingsOpen, setIsSettingsOpen] = useState(false)
    const [isFullscreen, setIsFullscreen] = useState(false)
    const [showFullscreenControls, setShowFullscreenControls] = useState(false)
    const [isFixedLayout, setIsFixedLayout] = useState(false)
    const [settings, setSettings] = useState<ReaderSettings>(() => {
        const saved = localStorage.getItem('epub-settings')
        return saved ? JSON.parse(saved) : DEFAULT_SETTINGS
    })

    console.log("App: Version 2.0 (Fixed Sync) loaded");

    // Persistence
    useEffect(() => {
        localStorage.setItem('epub-settings', JSON.stringify(settings))
    }, [settings])

    useEffect(() => {
        const handleFullscreenChange = () => {
            setIsFullscreen(Boolean(document.fullscreenElement))
        }

        document.addEventListener('fullscreenchange', handleFullscreenChange)
        return () => document.removeEventListener('fullscreenchange', handleFullscreenChange)
    }, [])

    useEffect(() => {
        if (!isFullscreen) {
            setShowFullscreenControls(false)
            if (fullscreenControlsTimeoutRef.current) {
                clearTimeout(fullscreenControlsTimeoutRef.current)
                fullscreenControlsTimeoutRef.current = null
            }
            return
        }

        setShowFullscreenControls(true)
        if (fullscreenControlsTimeoutRef.current) {
            clearTimeout(fullscreenControlsTimeoutRef.current)
        }
        fullscreenControlsTimeoutRef.current = setTimeout(() => {
            setShowFullscreenControls(false)
        }, 2000)

        return () => {
            if (fullscreenControlsTimeoutRef.current) {
                clearTimeout(fullscreenControlsTimeoutRef.current)
                fullscreenControlsTimeoutRef.current = null
            }
        }
    }, [isFullscreen])

    const getBookSyncId = (book: LocalBook) => {
        // Use the book's unique ID for sync - much more reliable than title/author
        return book.id;
    }

    const handleSelectBook = async (book: LocalBook) => {
        try {
            // 1. Fetch last position from local storage first (robust backup)
            const localState = await getReadingState(book.id)

            // 2. Then try Firestore as backup
            const syncId = getBookSyncId(book)
            const bookRef = doc(db, 'progress', syncId)

            console.log("App: Fetching initial position for book:", book.title)
            const bookSnap = await getDoc(bookRef)

            let initialLocation = null
            if (localState) {
                initialLocation = localState.lastLocation
                console.log("App: Local position found:", initialLocation)
            } else if (bookSnap.exists()) {
                initialLocation = bookSnap.data().lastLocation
                console.log("App: Cloud position found:", initialLocation)
            }

            // 3. Now set state and switch view
            setIsFixedLayout(false)
            setFileData(book.data)
            setCurrentBook(book)
            setLocation(initialLocation)
            setView('reader')

        } catch (error) {
            console.error("Error loading book:", error)
            alert("No se pudo cargar el libro.")
        }
    }

    const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const fullscreenControlsTimeoutRef = useRef<NodeJS.Timeout | null>(null);

    const handleProgressClick = (e: React.MouseEvent<HTMLDivElement>) => {
        if (!currentBook || !(window as any).epubRendition) return;

        const rect = e.currentTarget.getBoundingClientRect();
        const clickX = e.clientX - rect.left;
        const percentage = clickX / rect.width;

        // Get total locations from the book
        const rendition = (window as any).epubRendition;
        const book = rendition.book;

        if (book.locations && book.locations.length() > 0) {
            const targetCfi = book.locations.cfiFromPercentage(percentage);
            rendition.display(targetCfi);
        }
    };

    const handleLocationChange = (cfi: string) => {
        // Only save if it's different from what we currently have
        // to avoid redundant "page 1" saves during initial load
        if (location === cfi) return;

        setLocation(cfi)

        if (currentBook) {
            // Save to local storage first (robust backup)
            saveReadingState({
                bookId: currentBook.id,
                lastLocation: cfi,
                progress: progress,
                lastRead: Date.now()
            });

            // Debounce Firestore saves to once every 3 seconds
            if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);

            saveTimeoutRef.current = setTimeout(async () => {
                const syncId = getBookSyncId(currentBook)
                const bookRef = doc(db, 'progress', syncId)
                console.log("App: Saving bookmark to cloud...", cfi)
                try {
                    await setDoc(bookRef, {
                        lastLocation: cfi,
                        title: currentBook.title,
                        author: currentBook.author,
                        updatedAt: Date.now()
                    }, { merge: true })
                } catch (err) {
                    console.error("App: Failed to save bookmark to cloud:", err)
                }
            }, 3000);
        }
    }

    const toggleFullscreen = () => {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen()
        } else {
            if (document.exitFullscreen) {
                document.exitFullscreen()
            }
        }
    }

    const handleShowControls = () => {
        if (!isFullscreen) return
        setShowFullscreenControls(true)
        if (fullscreenControlsTimeoutRef.current) {
            clearTimeout(fullscreenControlsTimeoutRef.current)
        }
        fullscreenControlsTimeoutRef.current = setTimeout(() => {
            setShowFullscreenControls(false)
        }, 3000)
    }

    const exitFullscreen = async () => {
        if (document.fullscreenElement && document.exitFullscreen) {
            await document.exitFullscreen()
        }
    }

    const handleBackToLibrary = async () => {
        await exitFullscreen()
        setView('library')
        setFileData(null)
    }

    const themeColors = {
        white: 'bg-white text-gray-900 border-gray-100',
        sepia: 'bg-[#fbf0d9] text-[#5b4636] border-[#e8dcc4]',
        dark: 'bg-[#1a1a1a] text-gray-300 border-gray-800',
    }

    const headerFooterClasses = `transition-colors duration-500 border-opacity-50 ${settings.theme === 'dark' ? 'bg-[#0f172a] border-slate-800' :
        settings.theme === 'sepia' ? 'bg-[#fbf0d9] border-[#e8dcc4]' :
            'bg-slate-50/80 backdrop-blur-md border-slate-200'
        }`

    if (view === 'library') {
        return (
            <Library
                onSelectBook={handleSelectBook}
                theme={settings.theme}
                onOpenSettings={() => setIsSettingsOpen(true)}
                onUpdateTheme={(t) => setSettings({ ...settings, theme: t })}
            />
        )
    }

    return (
        <div
            className={`fixed inset-0 flex flex-col transition-colors duration-500 ${themeColors[settings.theme]} ${settings.theme === 'dark' ? 'dark' : ''} reader-container`}
        >
            {/* Header - Hidden in fullscreen */}
            {!isFullscreen && (
                <header className={`h-16 flex items-center justify-between px-4 sm:px-6 border-b z-30 ${headerFooterClasses}`}>
                    <div className="flex items-center gap-4">
                        <button
                            onClick={() => setIsSidebarOpen(true)}
                            className="p-2 hover:bg-black/5 dark:hover:bg-white/5 rounded-full transition-colors"
                        >
                            <Menu className="w-5 h-5" />
                        </button>
                        <button
                            onClick={() => {
                                setView('library')
                                setFileData(null) // Clear buffer to save memory
                            }}
                            className={`px-4 py-2 rounded-xl transition-all text-[10px] font-black tracking-widest uppercase border-2 flex items-center gap-2 ${settings.theme === 'dark' ? 'bg-slate-800 border-slate-700 hover:bg-slate-700' : 'bg-white border-slate-100 hover:bg-slate-50'}`}
                        >
                            <ChevronLeft className="w-4 h-4" />
                            Biblioteca
                        </button>
                        <div className="hidden sm:flex items-center gap-2">
                            <h1 className="text-sm font-bold tracking-tight opacity-70 truncate max-w-[200px]">
                                {currentBook?.title || 'Lector'}
                            </h1>
                            {isFixedLayout && (
                                <span
                                    className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-widest bg-blue-500/10 text-blue-500 border border-blue-500/20"
                                    title="Este EPUB usa diseño fijo (page a page) con animaciones CSS/JS incrustadas"
                                >
                                    <Sparkles className="w-3 h-3" />
                                    Diseño fijo
                                </span>
                            )}
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        <button
                            onClick={toggleFullscreen}
                            className="p-2 hover:bg-black/5 dark:hover:bg-white/5 rounded-full transition-colors"
                            title="Pantalla completa"
                        >
                            {isFullscreen ? <Minimize className="w-5 h-5" /> : <Maximize className="w-5 h-5" />}
                        </button>
                        <button
                            onClick={() => setIsSettingsOpen(true)}
                            className="p-2 hover:bg-black/5 dark:hover:bg-white/5 rounded-full transition-colors"
                        >
                            <Settings className="w-5 h-5" />
                        </button>
                    </div>
                </header>
            )}

            {isFullscreen && showFullscreenControls && (
                <div className="absolute top-3 left-3 z-40 flex items-center gap-2">
                    <button
                        onClick={handleBackToLibrary}
                        className={`px-3 py-2 rounded-xl text-[10px] font-black tracking-widest uppercase border-2 backdrop-blur-md transition-all ${settings.theme === 'dark'
                            ? 'bg-slate-900/80 border-slate-700 text-gray-200 hover:bg-slate-800'
                            : settings.theme === 'sepia'
                                ? 'bg-[#fbf0d9]/80 border-[#e8dcc4] text-[#5b4636] hover:bg-[#fbf0d9]'
                                : 'bg-white/80 border-slate-200 text-gray-900 hover:bg-white'
                            }`}
                        title="Volver a la biblioteca"
                    >
                        <ChevronLeft className="w-4 h-4 inline-block -mt-0.5" />
                        Biblioteca
                    </button>
                    <button
                        onClick={exitFullscreen}
                        className={`p-2 rounded-full border backdrop-blur-md transition-all ${settings.theme === 'dark'
                            ? 'bg-slate-900/80 border-slate-700 text-gray-200 hover:bg-slate-800'
                            : settings.theme === 'sepia'
                                ? 'bg-[#fbf0d9]/80 border-[#e8dcc4] text-[#5b4636] hover:bg-[#fbf0d9]'
                                : 'bg-white/80 border-slate-200 text-gray-900 hover:bg-white'
                            }`}
                        title="Salir de pantalla completa"
                    >
                        <Minimize className="w-5 h-5" />
                    </button>
                </div>
            )}

            {/* Main Content */}
            <main className="flex-1 relative overflow-hidden flex items-center justify-center">
                {/* Navigation Layers */}
                <div className="absolute inset-0 flex pointer-events-none">
                    {/* Left Click Zone (Prev) */}
                    <div
                        className="w-16 sm:w-24 h-full flex items-center justify-center cursor-pointer group z-20 pointer-events-auto"
                        onClick={() => (window as any).epubRendition?.prev()}
                    >
                        {!isFullscreen && (
                            <div className="p-4 rounded-full bg-black/0 group-hover:bg-black/5 dark:group-hover:bg-white/5 transition-all text-transparent group-hover:text-current hidden sm:block">
                                <ChevronLeft className="w-8 h-8" />
                            </div>
                        )}
                    </div>

                    {/* Center Zone (Controls) */}
                    <div
                        className="flex-1 h-full cursor-pointer pointer-events-auto"
                        onClick={handleShowControls}
                    />

                    {/* Right Click Zone (Next) */}
                    <div
                        className="w-16 sm:w-24 h-full flex items-center justify-center cursor-pointer group z-20 pointer-events-auto"
                        onClick={() => (window as any).epubRendition?.next()}
                    >
                        {!isFullscreen && (
                            <div className="p-4 rounded-full bg-black/0 group-hover:bg-black/5 dark:group-hover:bg-white/5 transition-all text-transparent group-hover:text-current hidden sm:block">
                                <ChevronRight className="w-8 h-8" />
                            </div>
                        )}
                    </div>
                </div>

                <div className={`w-full h-full mx-auto overflow-hidden transition-all duration-300 ${isFixedLayout
                    ? (isFullscreen ? 'max-w-none px-2 py-2' : 'max-w-6xl px-4 sm:px-10 py-6')
                    : (isFullscreen ? 'max-w-5xl px-4 py-2' : 'max-w-5xl px-4 sm:px-16 py-6')
                    }`}>
                    {fileData && (
                        <Reader
                            data={fileData}
                            location={location}
                            onLocationChange={handleLocationChange}
                            onTocLoaded={(tocData) => setToc(tocData)}
                            onProgress={(p) => setProgress(p)}
                            onChapterInfo={setChapterInfo}
                            onLayoutDetected={setIsFixedLayout}
                            settings={settings}
                        />
                    )}
                </div>

                {/* Fullscreen Chapter Info Overlay */}
                {isFullscreen && chapterInfo && showFullscreenControls && (
                    <div className="absolute bottom-12 left-0 right-0 flex justify-center z-40 pointer-events-none">
                        <div className="bg-black/70 backdrop-blur-md text-white px-4 py-2 rounded-full shadow-lg flex items-center gap-4 animate-in fade-in slide-in-from-bottom-2">
                            <span className="text-[10px] font-bold uppercase opacity-70 truncate max-w-[150px]">{chapterInfo.label}</span>
                            <div className="w-24 h-1 bg-white/20 rounded-full overflow-hidden">
                                <div className="h-full bg-blue-500 rounded-full" style={{ width: `${chapterInfo.progress * 100}%` }} />
                            </div>
                            <span className="text-[10px] font-bold">{Math.round(chapterInfo.progress * 100)}%</span>
                        </div>
                    </div>
                )}
            </main>

            {/* Footer / Progress Bar */}
            <footer className={`transition-all duration-300 z-30 flex flex-col justify-center px-4 sm:px-8 relative ${isFullscreen
                ? 'fixed bottom-0 left-0 right-0 h-1.5 bg-transparent border-none opacity-0 hover:opacity-100 py-4'
                : `py-4 border-t ${headerFooterClasses}`
                }`}>

                {/* Chapter Info Floating Badge (Desktop Normal Mode) */}
                {!isFullscreen && chapterInfo && (
                    <div className="flex flex-col gap-1 mb-3">
                        <div className="flex justify-between items-end">
                            <div className="flex flex-col">
                                <span className="text-[9px] font-black uppercase tracking-[0.2em] opacity-40 mb-0.5">Capítulo Actual</span>
                                <h3 className="text-[11px] font-bold truncate max-w-[200px] sm:max-w-md leading-tight">
                                    {chapterInfo.label}
                                </h3>
                            </div>
                            <div className="text-right">
                                <span className="text-[10px] font-bold opacity-60">
                                    {Math.round(chapterInfo.progress * 100)}% del capítulo
                                </span>
                            </div>
                        </div>
                        {/* Chapter mini-progress bar */}
                        <div className="h-1 w-full bg-black/5 dark:bg-white/5 rounded-full overflow-hidden">
                            <div
                                className="h-full bg-blue-500/40 transition-all duration-500 rounded-full"
                                style={{ width: `${chapterInfo.progress * 100}%` }}
                            />
                        </div>
                    </div>
                )}

                {/* Main Progress Bar */}
                {!isFullscreen && (
                    <div className="flex justify-between items-center mb-1.5 mt-1">
                        <span className="text-[9px] font-black opacity-30 uppercase tracking-[0.2em]">Progreso Total</span>
                        <span className="text-[10px] font-black text-blue-500 tracking-wider">{(progress * 100).toFixed(1)}%</span>
                    </div>
                )}

                <div
                    className={`group relative w-full bg-black/10 dark:bg-white/10 rounded-full overflow-hidden cursor-pointer transition-all ${isFullscreen ? 'h-1.5 hover:h-2' : 'h-2 hover:h-2.5'}`}
                    onClick={handleProgressClick}
                >
                    <div
                        className="h-full bg-gradient-to-r from-blue-600 to-blue-400 transition-all duration-300 relative rounded-full"
                        style={{ width: `${progress * 100}%` }}
                    >
                        <div className="absolute inset-0 bg-white/20 animate-pulse-slow" />
                    </div>
                </div>
            </footer>

            {/* Components */}
            <Sidebar
                isOpen={isSidebarOpen}
                onClose={() => setIsSidebarOpen(false)}
                toc={toc}
                theme={settings.theme}
                onSelectChapter={(href) => {
                    (window as any).epubRendition?.display(href)
                }}
            />

            <SettingsPanel
                isOpen={isSettingsOpen}
                onClose={() => setIsSettingsOpen(false)}
                settings={settings}
                onUpdateSettings={setSettings}
                isFixedLayout={isFixedLayout}
            />
        </div>
    )
}

export default App
