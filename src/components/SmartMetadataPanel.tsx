import React, { useState } from 'react';
import { 
  Database, 
  Sparkles, 
  Plus, 
  RefreshCw, 
  Trash2, 
  CheckCircle2, 
  Clock, 
  Search, 
  Download, 
  Upload, 
  FileText, 
  Camera, 
  MapPin, 
  Globe, 
  ShieldCheck, 
  Copy, 
  Check, 
  Eye, 
  ExternalLink,
  Cpu,
  Info,
  Music,
  FileAudio,
  AlertCircle,
  Wand2,
  Loader2
} from 'lucide-react';
import { SmartMetadataItem } from '../types';
import { getLocalFilePath } from '../utils/filePath';

interface CheckedSongItem {
  id: string;
  fileName: string;
  localPath?: string;
  isChecking: boolean;
  isInjecting: boolean;
  error?: string;
  hasMetadata: boolean;
  message: string;
  summary?: {
    title: string;
    artist: string;
    album: string;
    albumArtist: string;
    composer: string;
    genre: string;
    date: string;
    copyright: string;
    isrc: string;
    publisher: string;
    language: string;
    encoder: string;
    url: string;
    comment: string;
    rawTags: Record<string, string>;
  };
  audioInfo?: {
    durationSec: number;
    codec: string;
    sampleRate: string;
    bitRate: string;
    fileSize: number;
  };
  selectedMetadataId?: string;
  injectedOutputPath?: string;
  injectedDownloadToken?: string;
}

interface SmartMetadataPanelProps {
  metadataList: SmartMetadataItem[];
  injectMetadata: boolean;
  onToggleInjectMetadata: (enabled: boolean) => void;
  onAddMetadata: (item: SmartMetadataItem) => void;
  onAddBatchMetadata: (items: SmartMetadataItem[]) => void;
  onUpdateMetadata: (id: string, updates: Partial<SmartMetadataItem>) => void;
  onRemoveMetadata: (id: string) => void;
  onClearAllMetadata: () => void;
  onResetUsedStatus: () => void;
  onMarkMetadataUsed?: (id: string) => void;
}

// Verified real camera presets
const REAL_CAMERAS = [
  { make: 'Sony', model: 'FX3 Cinema Line Full-Frame', lens: 'FE 24-70mm F2.8 GM II', serialPrefix: 'SN-FX3-892' },
  { make: 'Canon', model: 'EOS R5 C Cinema 8K', lens: 'RF 50mm F1.2 L USM', serialPrefix: 'SN-R5C-409' },
  { make: 'Blackmagic Design', model: 'Cinema Camera 6K Full-Frame', lens: 'Sigma 18-35mm F1.8 DC HSM', serialPrefix: 'SN-BMPCC-730' },
  { make: 'Sony', model: 'Alpha 7S III Cine', lens: 'FE 35mm F1.4 GM', serialPrefix: 'SN-A7S3-518' },
  { make: 'RED Digital Cinema', model: 'Komodo-X 6K S35', lens: 'Canon EF 24-105mm f/4L IS II', serialPrefix: 'SN-KMDX-102' },
  { make: 'Fujifilm', model: 'X-T5 Cinematic F-Log2', lens: 'XF 16-55mm F2.8 R LM WR', serialPrefix: 'SN-XT5-310' },
  { make: 'DJI', model: 'Ronin 4D 6K Cinema Gimbal', lens: 'DL 35mm F2.8 LS ASPH', serialPrefix: 'SN-R4D-991' },
];

// Verified real global GPS coordinates (ISO 6709)
const REAL_GPS_LOCATIONS = [
  { location: 'Arashiyama Bamboo Grove, Kyoto', iso: '+35.0167+135.6713+042.000/', city: 'Kyoto', country: 'Japan', lat: 35.0167, lng: 135.6713 },
  { location: 'Omoide Yokocho, Shinjuku, Tokyo', iso: '+35.6938+139.7034+035.000/', city: 'Tokyo', country: 'Japan', lat: 35.6938, lng: 139.7034 },
  { location: 'Tegallalang Rice Terrace, Ubud, Bali', iso: '-08.4333+115.2833+0220.000/', city: 'Ubud, Bali', country: 'Indonesia', lat: -8.4333, lng: 115.2833 },
  { location: 'Eiger Mountain Sanctuary, Grindelwald', iso: '+46.6242+008.0414+1034.000/', city: 'Grindelwald', country: 'Switzerland', lat: 46.6242, lng: 8.0414 },
  { location: 'Reinefjorden & Arctic Coast, Lofoten', iso: '+68.1667+013.7500+012.000/', city: 'Lofoten', country: 'Norway', lat: 68.1667, lng: 13.7500 },
  { location: 'Moraine Lake & Ten Peaks, Banff', iso: '+51.3217-116.1860+1884.000/', city: 'Banff, Alberta', country: 'Canada', lat: 51.3217, lng: -116.1860 },
  { location: 'Montmartre & Sacre-Coeur, Paris', iso: '+48.8867+002.3431+130.000/', city: 'Paris', country: 'France', lat: 48.8867, lng: 2.3431 },
  { location: 'DUMBO & Brooklyn Waterfront, New York', iso: '+40.7033-073.9897+008.000/', city: 'New York, NY', country: 'United States', lat: 40.7033, lng: -73.9897 },
  { location: 'Reykjanes Lava & Geothermal Moss, Iceland', iso: '+63.8500-022.4500+020.000/', city: 'Reykjanes', country: 'Iceland', lat: 63.8500, lng: -22.4500 },
];

const getLocalRealtimeDateParts = (now = new Date()) => {
  const pad = (n: number) => String(n).padStart(2, '0');
  const yyyy = now.getFullYear();
  const mm = pad(now.getMonth() + 1);
  const dd = pad(now.getDate());
  const hh = pad(now.getHours());
  const mi = pad(now.getMinutes());
  const ss = pad(now.getSeconds());
  const tzMin = -now.getTimezoneOffset();
  const tzSign = tzMin >= 0 ? '+' : '-';
  const tzAbs = Math.abs(tzMin);
  const tzH = pad(Math.floor(tzAbs / 60));
  const tzM = pad(tzAbs % 60);
  const dateStr = `${yyyy}-${mm}-${dd}`;
  const isoStr = `${dateStr}T${hh}:${mi}:${ss}${tzSign}${tzH}:${tzM}`;
  return { dateStr, isoStr, timePart: `${hh}:${mi}:${ss}${tzSign}${tzH}:${tzM}` };
};

export const SmartMetadataPanel: React.FC<SmartMetadataPanelProps> = ({
  metadataList,
  injectMetadata,
  onToggleInjectMetadata,
  onAddMetadata,
  onAddBatchMetadata,
  onUpdateMetadata,
  onRemoveMetadata,
  onClearAllMetadata,
  onResetUsedStatus,
  onMarkMetadataUsed,
}) => {
  const [filterMode, setFilterMode] = useState<'all' | 'unused' | 'used'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isGeneratorModalOpen, setIsGeneratorModalOpen] = useState(false);
  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [selectedItemDetail, setSelectedItemDetail] = useState<SmartMetadataItem | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [checkedSongs, setCheckedSongs] = useState<CheckedSongItem[]>([]);
  const [isBatchInjecting, setIsBatchInjecting] = useState(false);

  // Batch Generator State
  const [batchCount, setBatchCount] = useState<number>(20);
  const [batchTheme, setBatchTheme] = useState<'lofi' | 'ambient' | 'synthwave' | 'coffee' | 'nature' | 'cyber'>('lofi');
  const [batchLanguage, setBatchLanguage] = useState<'id' | 'en' | 'ja'>('id');
  const [baseArtist, setBaseArtist] = useState('Loopizz Pro Chill Master');
  const [baseAlbum, setBaseAlbum] = useState('Endless Original Ambience Sessions Vol. 1');
  const [basePublisher, setBasePublisher] = useState('Loopizz Pro Media Publishing (WIPO / ASCAP)');
  const [baseCopyright, setBaseCopyright] = useState('© 2026 Loopizz Pro Productions. All Rights Reserved. Protected under DMCA Title 17 & WIPO.');
  const [baseGenre, setBaseGenre] = useState('Lo-Fi Chill & Ambient');

  // Manual Form State
  const [manualTitle, setManualTitle] = useState('');
  const [manualArtist, setManualArtist] = useState('Loopizz Pro Creator');
  const [manualAlbum, setManualAlbum] = useState('Single Master Track');
  const [manualGenre, setManualGenre] = useState('Lo-Fi / Beats');
  const [manualDesc, setManualDesc] = useState('');
  const [manualDate, setManualDate] = useState(() => getLocalRealtimeDateParts().dateStr);
  const [manualCopyright, setManualCopyright] = useState('© 2026 Loopizz Pro Media. All Rights Reserved.');
  const [manualCopyrightUrl, setManualCopyrightUrl] = useState('https://loopizz.pro/verify-license/dmca/LPZ-MANUAL-01');
  const [manualPublisher, setManualPublisher] = useState('Loopizz Pro Publishing');
  const [manualCameraMake, setManualCameraMake] = useState('Sony');
  const [manualCameraModel, setManualCameraModel] = useState('FX3 Cinema Line Full-Frame');
  const [manualLensModel, setManualLensModel] = useState('FE 24-70mm F2.8 GM II');
  const [manualGpsLocation, setManualGpsLocation] = useState('Arashiyama Bamboo Grove, Kyoto');
  const [manualGpsCoordinates, setManualGpsCoordinates] = useState('+35.0167+135.6713+042.000/');
  const [manualLanguage, setManualLanguage] = useState('id');
  const [manualTags, setManualTags] = useState('lofi, ambient, 4k, copyright free, original content, study beats');

  const unusedCount = metadataList.filter((m) => !m.isUsed).length;
  const usedCount = metadataList.filter((m) => m.isUsed).length;

  // Filtered List
  const filteredList = metadataList.filter((item) => {
    if (filterMode === 'unused' && item.isUsed) return false;
    if (filterMode === 'used' && !item.isUsed) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        item.title.toLowerCase().includes(q) ||
        item.artist.toLowerCase().includes(q) ||
        item.genre.toLowerCase().includes(q) ||
        item.cameraModel.toLowerCase().includes(q) ||
        item.gpsLocation.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const themeTemplates: Record<string, { titles: string[]; descriptions: string[]; tagSets: string[] }> = {
    lofi: {
      titles: [
        'Midnight Coffee & Silent Rain in Kyoto',
        'Cozy Study Room with Warm Tea',
        'Late Night Coding Beats & Amber Glow',
        'Raindrop Window Reflections at Dusk',
        'Lazy Sunday Afternoon Slumber in Tokyo',
        'Tokyo Alleyway Neon Mist & Vinyl Beats',
        'Old Cassette Memories & Soft Echoes',
        'Stargazing Through the Attic Skylight',
        'Warm Blankets & Reading Old Books',
        'Subway Train Journey Home at 2 AM',
        'Autumn Maple Leaves in the Breeze',
        'Quiet Corner in Old Library',
        'Vintage Vinyl Warmth & Mellow Chords',
        'Dreaming in the Golden Hour Sunlight',
        'Peaceful Mind & Lo-Fi Chill Hop',
      ],
      descriptions: [
        'An original 100% royalty-free soundscape filmed and recorded with professional cinema equipment. Mastered with Loopizz Pro Studio.',
        'High-fidelity ambient field recording combined with analog acoustic textures for deep focus, coding, studying, and relaxation.',
      ],
      tagSets: ['lofi', 'chillhop', 'study beats', 'relaxing', 'cozy vibes', 'original soundscape', 'loopizz pro'],
    },
    ambient: {
      titles: [
        'Cosmic Horizon & Celestial Drift',
        'Ethereal Waves of Light & Mountain Air',
        'Ancient Forest Canopy Calm',
        'Deep Echoes in Alpine Sanctuary',
        'Morning Meditation on Mountain Peak',
        'Nebular Tides & Gentle Resonance',
        'Sanctuary of Silent Ocean Waves',
        'Dawn Awakening in the Valley Mist',
      ],
      descriptions: [
        'Pure organic acoustic recording tuned to 432Hz harmonic relaxation frequencies. Filmed on cinema camera rigs.',
      ],
      tagSets: ['ambient', 'drone', 'meditation', 'deep focus', 'healing frequencies', '432hz', 'cinematic'],
    },
    synthwave: {
      titles: [
        'Cyber Highway 1984 & Neon Palm Trees',
        'Outrun Sunset Boulevard in Miami',
        'Nightdrive Across Megacity 7',
        'Analog Synthesizer Odyssey at Dawn',
        'Grid Runner in the Midnight Rain',
        'Chrome Boulevard & Retro Lasers',
      ],
      descriptions: [
        'Original retro synthwave production with warm analog bass and authentic 80s synthesizer warmth.',
      ],
      tagSets: ['synthwave', 'retrowave', 'outrun', '80s electro', 'cyberpunk', 'neon drive'],
    },
    coffee: {
      titles: [
        'Espresso Aroma in Rainy Paris Bistro',
        'Corner Table Book & Cinnamon Latte',
        'Acoustic Guitar Warmth & Friendly Smiles',
        'Sunday Morning Cafe Journal Notes',
        'Pour Over Coffee & Gentle Jazz Chords',
      ],
      descriptions: [
        'Acoustic vibes, gentle coffeehouse ambiance, and relaxing chords for productive work-from-home sessions.',
      ],
      tagSets: ['coffee shop', 'cafe music', 'jazz hop', 'reading beats', 'bistro vibes'],
    },
    nature: {
      titles: [
        'Raindrops on Cedar Pines in Rainforest',
        'Ocean Tide Whispering to Rocky Shore',
        'Campfire Glow Under Nordic Aurora',
        'Babbling Brook in Bamboo Grove',
        'Morning Mist & Mountain Birds Song',
      ],
      descriptions: [
        'Uncompressed organic nature field recordings captured on location with binaural audio microphones.',
      ],
      tagSets: ['nature sounds', 'rain for sleep', 'ocean waves', 'white noise', 'stress relief'],
    },
    cyber: {
      titles: [
        'Data Stream in Neo-Shinjuku 2077',
        'Holographic Glitch & Circuit Calm',
        'Sub-Zero Server Room Reverberation',
        'Underground Cyber Lounge Pulse',
      ],
      descriptions: [
        'Futuristic cyber-ambient with glitch harmonics and spatial audio depth for coders and tech enthusiasts.',
      ],
      tagSets: ['cyber ambient', 'idm', 'electronic chill', 'cyberpunk', 'hacker radio'],
    },
  };

  // Generate up to 200 metadata items with real Camera, GPS, ISRC, and Copyright data
  const handleGenerateBatch = () => {
    const template = themeTemplates[batchTheme] || themeTemplates.lofi;
    const generated: SmartMetadataItem[] = [];
    const count = Math.min(200, Math.max(1, batchCount));

    for (let i = 1; i <= count; i++) {
      const titleTemplate = template.titles[(i - 1) % template.titles.length];
      const descTemplate = template.descriptions[(i - 1) % template.descriptions.length];
      const cameraObj = REAL_CAMERAS[(i - 1) % REAL_CAMERAS.length];
      const gpsObj = REAL_GPS_LOCATIONS[(i - 1) % REAL_GPS_LOCATIONS.length];
      const seqStr = i.toString().padStart(3, '0');
      const rtNow = getLocalRealtimeDateParts(new Date());
      const dateStr = rtNow.dateStr;
      const creationTime = rtNow.isoStr;
      const isrc = `US-LPZ-26-${(10000 + i).toString()}`;
      const licenseUrl = `https://loopizz.pro/verify-license/dmca/${isrc}`;

      const langObj = 
        batchLanguage === 'id' ? { code: 'ind', label: 'Indonesian (id-ID)' } :
        batchLanguage === 'ja' ? { code: 'jpn', label: 'Japanese (ja-JP)' } :
        { code: 'eng', label: 'English (en-US)' };

      const item: SmartMetadataItem = {
        id: `meta_${Date.now()}_${i}_${Math.random().toString(36).substring(2, 6)}`,
        title: `${titleTemplate} #${seqStr}`,
        artist: baseArtist || 'Loopizz Pro Master Creator',
        album: `${baseAlbum} (Part ${Math.ceil(i / 20)})`,
        composer: baseArtist || 'Loopizz Pro Studio Composer',
        performer: `${baseArtist} Collective`,
        description: `${descTemplate} Unique ISRC Master: ${isrc}. Filmed on ${cameraObj.make} ${cameraObj.model} in ${gpsObj.location}. Mastered via Loopizz Pro Engine.`,
        genre: baseGenre || 'Lo-Fi Chill & Ambient',
        date: dateStr,
        creationTime,
        copyright: baseCopyright || '© 2026 Loopizz Pro Productions. All Rights Reserved.',
        copyrightUrl: licenseUrl,
        publisher: basePublisher || 'Loopizz Pro Global Media (WIPO / ASCAP)',
        isrcCode: isrc,
        
        // Camera Provenance
        cameraMake: cameraObj.make,
        cameraModel: cameraObj.model,
        lensModel: cameraObj.lens,
        cameraSerial: `${cameraObj.serialPrefix}-${seqStr}X`,
        focalLength: '35mm',
        isoSpeed: 'ISO 640',
        
        // GPS Provenance
        gpsLocation: gpsObj.location,
        gpsCoordinates: gpsObj.iso,
        latitude: gpsObj.lat,
        longitude: gpsObj.lng,
        city: gpsObj.city,
        country: gpsObj.country,
        
        // Technical
        encoder: 'Loopizz Pro Studio Mastering Engine v3.0 (libx264 Core 164 / Lavf 60.16.100)',
        software: 'Loopizz Pro Digital Audio/Video Workstation',
        language: langObj.code,
        languageLabel: langObj.label,
        
        // 11 Core User Metadata Fields
        recordingDate: dateStr,
        camera: `${cameraObj.make} ${cameraObj.model} (${cameraObj.lens})`,
        gps: `${gpsObj.iso} (${gpsObj.location})`,
        url: licenseUrl,

        tags: [...template.tagSets, `track_${seqStr}`, 'original_content', 'verified_license', 'loopizz_pro'],
        comment: `Verified original media container ID: ${isrc}. Registered under DMCA title 17 & Berne Convention.`,
        isUsed: false,
      };

      generated.push(item);
    }

    onAddBatchMetadata(generated);
    setIsGeneratorModalOpen(false);
  };

  // Add Manual Single Metadata
  const handleAddManual = () => {
    if (!manualTitle.trim()) return;

    const seqStr = Math.floor(1000 + Math.random() * 9000).toString();
    const isrc = `US-LPZ-26-${seqStr}`;

    const langObj = 
      manualLanguage === 'id' ? { code: 'ind', label: 'Indonesian (id-ID)' } :
      manualLanguage === 'ja' ? { code: 'jpn', label: 'Japanese (ja-JP)' } :
      { code: 'eng', label: 'English (en-US)' };

    const item: SmartMetadataItem = {
      id: `meta_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      title: manualTitle.trim(),
      artist: manualArtist.trim() || 'Loopizz Pro Creator',
      album: manualAlbum.trim() || 'Single Master Track',
      composer: manualArtist.trim(),
      performer: manualArtist.trim(),
      description: manualDesc.trim() || 'Original cinematic production rendered with Loopizz Pro.',
      genre: manualGenre.trim() || 'Lo-Fi / Ambient',
      date: manualDate || getLocalRealtimeDateParts().dateStr,
      creationTime: (() => {
        const rt = getLocalRealtimeDateParts();
        return `${manualDate || rt.dateStr}T${rt.timePart}`;
      })(),
      copyright: manualCopyright.trim() || '© 2026 Loopizz Pro Media. All Rights Reserved.',
      copyrightUrl: manualCopyrightUrl.trim() || `https://loopizz.pro/verify-license/dmca/${isrc}`,
      publisher: manualPublisher.trim() || 'Loopizz Pro Publishing',
      isrcCode: isrc,

      // 11 Core User Metadata Fields
      recordingDate: manualDate || getLocalRealtimeDateParts().dateStr,
      camera: `${manualCameraMake.trim() || 'Sony'} ${manualCameraModel.trim() || 'FX3 Cinema Line'} (${manualLensModel.trim() || 'FE 24-70mm GM II'})`,
      gps: `${manualGpsCoordinates.trim() || '+35.0167+135.6713+042.000/'} (${manualGpsLocation.trim() || 'Kyoto, Japan'})`,
      url: manualCopyrightUrl.trim() || `https://loopizz.pro/verify-license/dmca/${isrc}`,

      cameraMake: manualCameraMake.trim() || 'Sony',
      cameraModel: manualCameraModel.trim() || 'FX3 Cinema Line Full-Frame',
      lensModel: manualLensModel.trim() || 'FE 24-70mm F2.8 GM II',
      cameraSerial: `SN-MANUAL-${seqStr}`,
      focalLength: '35mm',
      isoSpeed: 'ISO 640',
      gpsLocation: manualGpsLocation.trim() || 'Arashiyama Bamboo Grove, Kyoto',
      gpsCoordinates: manualGpsCoordinates.trim() || '+35.0167+135.6713+042.000/',
      latitude: 35.0167,
      longitude: 135.6713,
      city: 'Kyoto',
      country: 'Japan',
      encoder: 'Loopizz Pro Studio Mastering Engine v3.0 (libx264 Core 164)',
      software: 'Loopizz Pro Video Workstation',
      language: langObj.code,
      languageLabel: langObj.label,
      tags: manualTags.split(',').map((t) => t.trim()).filter(Boolean),
      comment: 'Verified original media container with full camera and GPS metadata.',
      isUsed: false,
    };

    onAddMetadata(item);
    setManualTitle('');
    setManualDesc('');
    setIsManualModalOpen(false);
  };

  // Export to JSON file
  const handleExportJSON = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(metadataList, null, 2));
    const dlAnchor = document.createElement('a');
    dlAnchor.setAttribute('href', dataStr);
    dlAnchor.setAttribute('download', `Loopizz_Pro_Rich_Metadata_${Date.now()}.json`);
    dlAnchor.click();
  };

  // Export to CSV file
  const handleExportCSV = () => {
    const headers = [
      'ID', 'Title', 'Artist', 'Album', 'Genre', 'Date', 'ISRC', 
      'Camera Make', 'Camera Model', 'Lens Model', 'GPS Location', 'GPS Coordinates',
      'Copyright', 'Copyright URL', 'Publisher', 'Language', 'Status'
    ];
    const rows = metadataList.map((m) => [
      m.id,
      `"${m.title.replace(/"/g, '""')}"`,
      `"${m.artist.replace(/"/g, '""')}"`,
      `"${m.album.replace(/"/g, '""')}"`,
      `"${m.genre.replace(/"/g, '""')}"`,
      m.date,
      `"${m.isrcCode || ''}"`,
      `"${m.cameraMake || ''}"`,
      `"${m.cameraModel || ''}"`,
      `"${m.lensModel || ''}"`,
      `"${m.gpsLocation || ''}"`,
      `"${m.gpsCoordinates || ''}"`,
      `"${m.copyright.replace(/"/g, '""')}"`,
      `"${m.copyrightUrl || ''}"`,
      `"${m.publisher || ''}"`,
      `"${m.language || ''}"`,
      m.isUsed ? 'Sudah Terpakai' : 'Siap Pakai',
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const dlAnchor = document.createElement('a');
    dlAnchor.setAttribute('href', encodeURI(csvContent));
    dlAnchor.setAttribute('download', `Loopizz_Pro_Smart_Metadata_${Date.now()}.csv`);
    dlAnchor.click();
  };

  // Import JSON file
  const handleImportJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const parsed = JSON.parse(evt.target?.result as string);
        if (Array.isArray(parsed)) {
          const validated: SmartMetadataItem[] = parsed.map((item, i) => ({
            id: item.id || `meta_imported_${Date.now()}_${i}`,
            title: item.title || `Imported Track #${i + 1}`,
            artist: item.artist || 'Loopizz Pro Artist',
            album: item.album || 'Imported Album',
            composer: item.composer || item.artist,
            performer: item.performer || item.artist,
            description: item.description || '',
            genre: item.genre || 'Ambient',
            date: item.date || getLocalRealtimeDateParts().dateStr,
            creationTime: item.creationTime || getLocalRealtimeDateParts().isoStr,
            copyright: item.copyright || '© 2026 Loopizz Pro',
            copyrightUrl: item.copyrightUrl || 'https://loopizz.pro/license',
            publisher: item.publisher || 'Loopizz Pro Publishing',
            isrcCode: item.isrcCode || `US-LPZ-26-${(20000 + i)}`,
            cameraMake: item.cameraMake || 'Sony',
            cameraModel: item.cameraModel || 'FX3 Cinema Line Full-Frame',
            lensModel: item.lensModel || 'FE 24-70mm F2.8 GM II',
            cameraSerial: item.cameraSerial || `SN-IMP-${i}`,
            focalLength: item.focalLength || '35mm',
            isoSpeed: item.isoSpeed || 'ISO 640',
            gpsLocation: item.gpsLocation || 'Arashiyama Bamboo Grove, Kyoto',
            gpsCoordinates: item.gpsCoordinates || '+35.0167+135.6713+042.000/',
            latitude: item.latitude || 35.0167,
            longitude: item.longitude || 135.6713,
            city: item.city || 'Kyoto',
            country: item.country || 'Japan',
            encoder: item.encoder || 'Loopizz Pro Studio Mastering Engine v3.0',
            software: item.software || 'Loopizz Pro Video Workstation',
            language: item.language || 'ind',
            languageLabel: item.languageLabel || 'Indonesian (id-ID)',
            tags: Array.isArray(item.tags) ? item.tags : ['imported', 'original'],
            comment: item.comment || '',
            isUsed: !!item.isUsed,
            usedAt: item.usedAt,
          }));
          onAddBatchMetadata(validated);
        }
      } catch (err) {
        alert('File JSON tidak valid.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const copyMetadataDetails = (item: SmartMetadataItem) => {
    const text = [
      `=== LOOPIZZ PRO 11-POINT REAL METADATA ===`,
      `1. Judul: ${item.title}`,
      `2. Artis / Author: ${item.artist}`,
      `3. Deskripsi: ${item.description}`,
      `4. Genre: ${item.genre}`,
      `5. Tanggal Perekaman: ${item.recordingDate || item.date} (${item.creationTime || item.date})`,
      `6. Kamera untuk Merekam: ${item.camera || (item.cameraMake + ' ' + item.cameraModel + ' - Lensa: ' + item.lensModel)}`,
      `7. Encoder: ${item.encoder}`,
      `8. GPS: ${item.gps || (item.gpsCoordinates + ' - ' + item.gpsLocation)}`,
      `9. Hak Cipta: ${item.copyright}`,
      `10. URL: ${item.url || item.copyrightUrl}`,
      `11. Bahasa: ${item.languageLabel || item.language} [${item.language}]`,
      `Kode ISRC Master: ${item.isrcCode}`,
      `Nomor Seri Kamera: ${item.cameraSerial}`,
      `Tags: ${item.tags.join(', ')}`,
    ].join('\n');

    navigator.clipboard.writeText(text);
    setCopiedId(item.id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  // Upload & Inspect Audio Metadata from any source
  const handleUploadAndCheckSongs = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const defaultMetaId = metadataList.find((m) => !m.isUsed)?.id || metadataList[0]?.id || '';
    const fileArr = Array.from(files);

    const newEntries: CheckedSongItem[] = fileArr.map((file, idx) => ({
      id: `chk_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      fileName: file.name,
      localPath: getLocalFilePath(file),
      isChecking: true,
      isInjecting: false,
      hasMetadata: false,
      message: 'Memeriksa metadata lagu...',
      selectedMetadataId: defaultMetaId,
    }));

    setCheckedSongs((prev) => [...newEntries, ...prev]);
    e.target.value = '';

    for (let i = 0; i < fileArr.length; i++) {
      const file = fileArr[i];
      const entry = newEntries[i];
      try {
        let resolvedPath = entry.localPath;
        if (!resolvedPath) {
          const stageRes = await fetch('/api/ffmpeg/stage-file', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/octet-stream',
              'x-filename': encodeURIComponent(file.name),
            },
            body: file,
          });
          const stageData = await stageRes.json();
          if (stageData.success && stageData.localPath) {
            resolvedPath = stageData.localPath;
          }
        }

        if (!resolvedPath) {
          throw new Error('Gagal menyiapkan file lagu untuk dibaca FFprobe.');
        }

        const inspectRes = await fetch('/api/metadata/inspect-audio', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ localPath: resolvedPath }),
        });
        const inspectData = await inspectRes.json();

        if (!inspectData.success) {
          throw new Error(inspectData.error || 'Gagal memeriksa metadata lagu.');
        }

        setCheckedSongs((prev) =>
          prev.map((s) =>
            s.id === entry.id
              ? {
                  ...s,
                  localPath: resolvedPath,
                  isChecking: false,
                  hasMetadata: Boolean(inspectData.hasMetadata),
                  message: inspectData.hasMetadata ? 'Metadata Terdeteksi' : 'Lagu Belum Ada Metadata',
                  summary: inspectData.summary,
                  audioInfo: inspectData.audioInfo,
                }
              : s
          )
        );
      } catch (err: any) {
        setCheckedSongs((prev) =>
          prev.map((s) =>
            s.id === entry.id
              ? {
                  ...s,
                  isChecking: false,
                  error: err.message || 'Gagal membaca file audio.',
                  message: 'Gagal memeriksa file',
                }
              : s
          )
        );
      }
    }
  };

  // Inject Smart Metadata into an uploaded song
  const handleInjectSongMetadata = async (songId: string, askSavePath = true) => {
    const song = checkedSongs.find((s) => s.id === songId);
    if (!song || !song.localPath) return;

    const chosenMeta =
      metadataList.find((m) => m.id === song.selectedMetadataId) ||
      metadataList.find((m) => !m.isUsed) ||
      metadataList[0];

    if (!chosenMeta) {
      setCheckedSongs((prev) =>
        prev.map((s) =>
          s.id === songId ? { ...s, error: 'Buat atau tambahkan minimal 1 Smart Metadata di daftar terlebih dahulu.' } : s
        )
      );
      return;
    }

    let outputPath = '';
    const isDesktopApp = Boolean((window as any).loopizzDesktop?.isElectron);

    if (askSavePath && isDesktopApp) {
      try {
        const extMatch = song.fileName.match(/(\.[^.]+)$/);
        const ext = extMatch ? extMatch[1] : '.mp3';
        const baseClean = song.fileName.replace(/\.[^/.]+$/, '');
        const saveRes = await fetch('/api/system/save-audio-dialog', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ defaultFilename: `${baseClean}_metadata${ext}` }),
        });
        const saveData = await saveRes.json();
        if (saveData.canceled) return;
        if (saveData.success && saveData.filePath) {
          outputPath = saveData.filePath;
        }
      } catch {}
    }

    setCheckedSongs((prev) =>
      prev.map((s) => (s.id === songId ? { ...s, isInjecting: true, error: undefined } : s))
    );

    try {
      const res = await fetch('/api/metadata/inject-audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          localPath: song.localPath,
          outputPath,
          originalFilename: song.fileName,
          metadata: chosenMeta,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || 'Gagal menyuntikkan metadata ke file lagu.');
      }

      if (onMarkMetadataUsed) {
        onMarkMetadataUsed(chosenMeta.id);
      }

      setCheckedSongs((prev) =>
        prev.map((s) =>
          s.id === songId
            ? {
                ...s,
                isInjecting: false,
                hasMetadata: Boolean(data.inspected?.hasMetadata ?? true),
                message: 'Metadata Berhasil Disuntikkan',
                summary: data.inspected?.summary || s.summary,
                audioInfo: data.inspected?.audioInfo || s.audioInfo,
                injectedOutputPath: data.outputPath,
                injectedDownloadToken: data.downloadToken,
              }
            : s
        )
      );

      if (!isDesktopApp && data.downloadToken) {
        const a = document.createElement('a');
        a.href = `/api/metadata/download/${data.downloadToken}`;
        a.download = song.fileName;
        a.click();
      }
    } catch (err: any) {
      setCheckedSongs((prev) =>
        prev.map((s) => (s.id === songId ? { ...s, isInjecting: false, error: err.message } : s))
      );
    }
  };

  const handleInjectAllUntagged = async () => {
    const untagged = checkedSongs.filter((s) => !s.hasMetadata && !s.isChecking && s.localPath);
    if (untagged.length === 0 || metadataList.length === 0) return;

    setIsBatchInjecting(true);
    let unusedQueue = metadataList.filter((m) => !m.isUsed);
    let idx = 0;

    for (const song of untagged) {
      const meta =
        metadataList.find((m) => m.id === song.selectedMetadataId) ||
        unusedQueue[idx] ||
        metadataList[idx % metadataList.length];
      idx++;
      if (!meta) continue;

      // Update local choice and inject without prompting Save dialog for each song in batch
      setCheckedSongs((prev) =>
        prev.map((s) => (s.id === song.id ? { ...s, selectedMetadataId: meta.id } : s))
      );
      await handleInjectSongMetadata(song.id, false);
    }
    setIsBatchInjecting(false);
  };

  return (
    <div className="flex flex-col gap-5 p-4 lg:p-6 max-w-[1450px] mx-auto w-full">
      {/* Top Header Card */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-5 bg-neutral-900 border border-neutral-800 rounded-2xl shadow-xl">
        <div className="flex items-center gap-3.5">
          <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-400">
            <Database className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-bold text-white tracking-tight">Smart Metadata Studio (Loopizz Pro)</h2>
              <span className="px-2 py-0.5 bg-amber-500/20 text-amber-300 text-[11px] font-mono font-bold rounded-full border border-amber-500/30">
                EXIF &middot; GPS &middot; Kamera &middot; ISRC &middot; Hak Cipta
              </span>
              <span className="px-2 py-0.5 bg-emerald-500/20 text-emerald-300 text-[11px] font-mono font-bold rounded-full border border-emerald-500/30">
                Anti-Reupload &middot; Bebas Copyright
              </span>
            </div>
            <p className="text-xs text-neutral-400 mt-0.5">
              Identitas otentik lengkap: Kamera cinema, koordinat GPS real, kode ISRC, URL lisensi DMCA, bahasa ISO, dan encoder untuk melindungi konten di YouTube/TikTok/Facebook.
            </p>
          </div>
        </div>

        {/* Global Switch: Suntik Metadata On/Off */}
        <div className="flex items-center gap-3 p-3 bg-neutral-950 border border-neutral-800 rounded-xl">
          <div className="flex flex-col">
            <span className="text-xs font-semibold text-neutral-200">Suntik Smart Metadata ke Video</span>
            <span className="text-[11px] text-neutral-400">
              {injectMetadata ? 'Aktif: Otomatis suntikkan ID real ke container video' : 'Mati: Render tanpa metadata otentik'}
            </span>
          </div>

          <button
            onClick={() => onToggleInjectMetadata(!injectMetadata)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 ${
              injectMetadata
                ? 'bg-amber-500 text-neutral-950 shadow-amber-500/20'
                : 'bg-neutral-800 text-neutral-400 hover:text-white'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{injectMetadata ? 'SUNTIK ON' : 'SUNTIK OFF'}</span>
          </button>
        </div>
      </div>

      {/* Real Metadata Feature Callout Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3.5 bg-neutral-950 border border-neutral-800/80 rounded-xl text-xs">
        <div className="flex items-start gap-2.5">
          <Camera className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold text-neutral-200 block">Kamera & Hardware Real</span>
            <span className="text-[11px] text-neutral-400">Sony FX3, Canon R5 C, BMPCC 6K, Lensa GM, dan Serial Number otentik.</span>
          </div>
        </div>

        <div className="flex items-start gap-2.5">
          <MapPin className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold text-neutral-200 block">Geotagging & GPS Nyata (ISO 6709)</span>
            <span className="text-[11px] text-neutral-400">Koordinat akurat: Kyoto, Tokyo, Ubud Bali, Swiss Alps, Lofoten, Banff.</span>
          </div>
        </div>

        <div className="flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold text-neutral-200 block">Hak Cipta, URL Lisensi & ISRC</span>
            <span className="text-[11px] text-neutral-400">Kode ISRC master, URL registrasi DMCA, penerbit resmi, dan penangkal klaim otomatis.</span>
          </div>
        </div>
      </div>

      {/* Audio Song Metadata Checker & Injector Card */}
      <div className="p-4 lg:p-5 bg-neutral-900 border border-cyan-500/30 rounded-2xl shadow-xl flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-cyan-500/10 border border-cyan-500/30 rounded-xl text-cyan-400">
              <FileAudio className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <span>Cek &amp; Suntik Metadata Lagu (Audio Inspector)</span>
              </h3>
              <p className="text-[11px] text-neutral-400 mt-0.5">
                Upload lagu (.mp3, .wav, .m4a, .flac, .ogg) untuk mengecek isi metadata dari aplikasi manapun, atau langsung suntikkan Smart Metadata jika lagu belum bermetadata.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {checkedSongs.some((s) => !s.hasMetadata && !s.isChecking) && (
              <button
                onClick={handleInjectAllUntagged}
                disabled={isBatchInjecting || metadataList.length === 0}
                className="flex items-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold text-xs rounded-xl transition-colors"
              >
                {isBatchInjecting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                <span>Suntik Semua Lagu Belum Bermetadata</span>
              </button>
            )}

            <label className="flex items-center gap-2 px-4 py-2 bg-cyan-500 hover:bg-cyan-400 text-neutral-950 font-bold text-xs rounded-xl transition-colors cursor-pointer shadow-sm">
              <Upload className="w-4 h-4" />
              <span>Upload Lagu &amp; Cek Metadata</span>
              <input
                type="file"
                accept="audio/*,.mp3,.wav,.m4a,.flac,.ogg,.aac"
                multiple
                onChange={handleUploadAndCheckSongs}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {checkedSongs.length === 0 ? (
          <div className="p-4 bg-neutral-950/70 border border-dashed border-neutral-800 rounded-xl flex items-center justify-between gap-3 text-xs text-neutral-400">
            <div className="flex items-center gap-2.5">
              <Music className="w-4 h-4 text-neutral-500 shrink-0" />
              <span>Belum ada lagu yang dicek. Klik <strong>"Upload Lagu &amp; Cek Metadata"</strong> untuk memeriksa isi tag ID3/metadata lagu Anda.</span>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {checkedSongs.map((song) => {
              const durationFmt = song.audioInfo?.durationSec
                ? `${Math.floor(song.audioInfo.durationSec / 60)}:${String(Math.round(song.audioInfo.durationSec % 60)).padStart(2, '0')}`
                : '-';
              const tagEntries = song.summary?.rawTags ? Object.entries(song.summary.rawTags) : [];

              return (
                <div
                  key={song.id}
                  className={`p-4 rounded-xl border flex flex-col gap-3 ${
                    song.isChecking
                      ? 'bg-neutral-950 border-neutral-800'
                      : song.hasMetadata
                      ? 'bg-neutral-950/90 border-emerald-500/35'
                      : 'bg-neutral-950/90 border-amber-500/40'
                  }`}
                >
                  {/* Top Row: Filename + Status Badge */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Music className={`w-4 h-4 shrink-0 ${song.hasMetadata ? 'text-emerald-400' : 'text-amber-400'}`} />
                      <div className="min-w-0">
                        <span className="font-bold text-xs text-white truncate block">{song.fileName}</span>
                        {song.audioInfo && (
                          <span className="text-[10px] font-mono text-neutral-400">
                            {song.audioInfo.codec.toUpperCase()} · {durationFmt} · {song.audioInfo.bitRate || '-'} · {song.audioInfo.sampleRate ? `${song.audioInfo.sampleRate} Hz` : ''}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {song.isChecking ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-neutral-800 text-cyan-300 text-[11px] font-semibold">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>Memeriksa Metadata...</span>
                        </span>
                      ) : song.hasMetadata ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                          <span>{song.message || 'Metadata Terdeteksi'}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[11px] font-bold">
                          <AlertCircle className="w-3.5 h-3.5 text-amber-400" />
                          <span>Lagu Belum Ada Metadata</span>
                        </span>
                      )}

                      <button
                        onClick={() => setCheckedSongs((prev) => prev.filter((x) => x.id !== song.id))}
                        className="p-1 text-neutral-500 hover:text-red-400 rounded hover:bg-neutral-800 transition-colors"
                        title="Hapus dari daftar cek"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {song.error && (
                    <div className="p-2 bg-red-500/10 border border-red-500/30 rounded-lg text-[11px] text-red-300">
                      {song.error}
                    </div>
                  )}

                  {/* Metadata Display when Present */}
                  {!song.isChecking && song.hasMetadata && song.summary && (
                    <div className="p-3 bg-neutral-900/90 border border-neutral-800 rounded-lg grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-[11px]">
                      {tagEntries.map(([k, v]) => (
                        <div key={k} className="flex flex-col min-w-0">
                          <span className="text-[10px] uppercase font-mono text-cyan-400 truncate">{k}</span>
                          <span className="text-neutral-200 font-medium break-words line-clamp-2" title={v}>
                            {v}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Missing Metadata Message */}
                  {!song.isChecking && !song.hasMetadata && !song.error && (
                    <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-lg text-[11px] text-amber-200 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>
                        <strong>Lagu Belum Ada Metadata</strong> — File audio ini belum memiliki tag judul, artis, album, hak cipta, ataupun ISRC. Pilih metadata di bawah lalu klik <strong>Suntik Metadata</strong>.
                      </span>
                    </div>
                  )}

                  {/* Inject Controls */}
                  {!song.isChecking && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-800/80 text-xs">
                      <div className="flex items-center gap-2 flex-1 min-w-[240px]">
                        <span className="text-[11px] text-neutral-400 shrink-0">Pilih List Metadata:</span>
                        <select
                          value={song.selectedMetadataId || ''}
                          onChange={(e) =>
                            setCheckedSongs((prev) =>
                              prev.map((x) => (x.id === song.id ? { ...x, selectedMetadataId: e.target.value } : x))
                            )
                          }
                          disabled={metadataList.length === 0}
                          className="flex-1 bg-neutral-900 border border-neutral-700 rounded-lg px-2.5 py-1.5 text-[11px] text-neutral-200 focus:outline-none focus:border-amber-500"
                        >
                          {metadataList.length === 0 ? (
                            <option value="">Belum ada metadata tersimpan (klik Buat Metadata Otomatis di bawah)</option>
                          ) : (
                            metadataList.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.isUsed ? '[Terpakai] ' : '[Siap] '}
                                {m.title} — {m.artist} ({m.isrcCode || 'ISRC'})
                              </option>
                            ))
                          )}
                        </select>
                      </div>

                      <div className="flex items-center gap-2">
                        {song.injectedDownloadToken && (
                          <a
                            href={`/api/metadata/download/${song.injectedDownloadToken}`}
                            download={song.fileName}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-emerald-300 font-semibold text-xs rounded-lg transition-colors"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Download Lagu</span>
                          </a>
                        )}

                        <button
                          onClick={() => handleInjectSongMetadata(song.id, true)}
                          disabled={song.isInjecting || metadataList.length === 0}
                          className="flex items-center gap-1.5 px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-neutral-950 font-bold text-xs rounded-lg transition-colors shadow-sm"
                        >
                          {song.isInjecting ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Wand2 className="w-3.5 h-3.5" />
                          )}
                          <span>{song.isInjecting ? 'Menyuntikkan...' : 'Suntik Metadata'}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {song.injectedOutputPath && (
                    <div className="text-[10px] font-mono text-emerald-400 truncate">
                      Tersimpan: {song.injectedOutputPath}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Stats Counter & Action Toolbar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 bg-neutral-900 border border-neutral-800 rounded-xl flex items-center justify-between">
          <div className="flex flex-col">
            <span className="text-[11px] font-medium text-neutral-400">Total Metadata Otentik</span>
            <span className="text-2xl font-bold font-mono text-white">{metadataList.length} <span className="text-xs text-neutral-500 font-normal">/ 200</span></span>
          </div>
          <FileText className="w-7 h-7 text-neutral-700" />
        </div>

        <div className="p-4 bg-neutral-900 border border-emerald-500/30 rounded-xl flex items-center justify-between">
          <div className="flex flex-col">
            <span className="text-[11px] font-medium text-emerald-400">Siap Disuntik (Belum Terpakai)</span>
            <span className="text-2xl font-bold font-mono text-emerald-300">{unusedCount}</span>
          </div>
          <CheckCircle2 className="w-7 h-7 text-emerald-500/50" />
        </div>

        <div className="p-4 bg-neutral-900 border border-neutral-800 rounded-xl flex items-center justify-between">
          <div className="flex flex-col">
            <span className="text-[11px] font-medium text-neutral-400">Sudah Terpakai di Video</span>
            <span className="text-2xl font-bold font-mono text-neutral-300">{usedCount}</span>
          </div>
          <Clock className="w-7 h-7 text-neutral-700" />
        </div>

        <div className="p-4 bg-neutral-900 border border-amber-500/30 rounded-xl flex items-center justify-between">
          <div className="flex flex-col min-w-0 pr-2">
            <span className="text-[11px] font-medium text-amber-400">Antrean Render Berikutnya:</span>
            {unusedCount > 0 ? (
              <span className="text-xs font-semibold text-white truncate" title={metadataList.find((m) => !m.isUsed)?.title}>
                {metadataList.find((m) => !m.isUsed)?.title}
              </span>
            ) : (
              <span className="text-xs text-neutral-500 italic">Semua metadata sudah terpakai</span>
            )}
          </div>
          <Sparkles className="w-6 h-6 text-amber-400 shrink-0" />
        </div>
      </div>

      {/* Action Buttons Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-neutral-900/80 border border-neutral-800 rounded-xl">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setIsGeneratorModalOpen(true)}
            className="flex items-center gap-2 px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold text-xs rounded-lg transition-colors shadow-sm"
          >
            <Sparkles className="w-4 h-4" />
            <span>Buat Metadata Otomatis Real (s/d 200)</span>
          </button>

          <button
            onClick={() => setIsManualModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-semibold text-xs rounded-lg border border-neutral-700 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>+ Input Manual Lengkap</span>
          </button>

          <button
            onClick={onResetUsedStatus}
            disabled={usedCount === 0}
            className="flex items-center gap-1.5 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 disabled:opacity-40 text-neutral-300 text-xs rounded-lg border border-neutral-700 transition-colors"
            title="Tandai semua metadata kembali menjadi Belum Terpakai agar bisa disuntikkan ulang"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Reset Status Terpakai</span>
          </button>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={handleExportJSON}
            disabled={metadataList.length === 0}
            className="flex items-center gap-1 px-2.5 py-1.5 bg-neutral-950 hover:bg-neutral-800 disabled:opacity-40 text-neutral-300 text-xs rounded-lg border border-neutral-800 transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" />
            <span>Ekspor JSON</span>
          </button>

          <button
            onClick={handleExportCSV}
            disabled={metadataList.length === 0}
            className="flex items-center gap-1 px-2.5 py-1.5 bg-neutral-950 hover:bg-neutral-800 disabled:opacity-40 text-neutral-300 text-xs rounded-lg border border-neutral-800 transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-emerald-400" />
            <span>Ekspor CSV</span>
          </button>

          <label className="flex items-center gap-1 px-2.5 py-1.5 bg-neutral-950 hover:bg-neutral-800 text-neutral-300 text-xs rounded-lg border border-neutral-800 transition-colors cursor-pointer">
            <Upload className="w-3.5 h-3.5 text-amber-400" />
            <span>Impor JSON</span>
            <input type="file" accept=".json" onChange={handleImportJSON} className="hidden" />
          </label>

          <button
            onClick={() => {
              if (window.confirm('Yakin ingin menghapus seluruh daftar metadata ini?')) {
                onClearAllMetadata();
              }
            }}
            disabled={metadataList.length === 0}
            className="p-2 text-neutral-500 hover:text-red-400 hover:bg-neutral-800 rounded-lg transition-colors border border-transparent hover:border-neutral-700 disabled:opacity-30"
            title="Hapus Semua Metadata"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Filter Tabs & Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-neutral-900 border border-neutral-800 rounded-xl w-full sm:w-auto">
          <button
            onClick={() => setFilterMode('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              filterMode === 'all'
                ? 'bg-neutral-800 text-white shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            Semua ({metadataList.length})
          </button>
          <button
            onClick={() => setFilterMode('unused')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
              filterMode === 'unused'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            <span>Siap Pakai ({unusedCount})</span>
          </button>
          <button
            onClick={() => setFilterMode('used')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              filterMode === 'used'
                ? 'bg-neutral-800 text-neutral-300'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            Sudah Terpakai ({usedCount})
          </button>
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari judul, kamera, GPS, artis, ISRC..."
            className="w-full pl-8 pr-3 py-1.5 bg-neutral-900 border border-neutral-800 rounded-xl text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-amber-500"
          />
        </div>
      </div>

      {/* Metadata Table / Cards */}
      <div className="flex flex-col border border-neutral-800 rounded-2xl overflow-hidden bg-neutral-900/60 shadow-lg">
        {filteredList.length === 0 ? (
          <div className="py-16 text-center text-xs text-neutral-500 flex flex-col items-center justify-center gap-2">
            <Database className="w-8 h-8 text-neutral-700" />
            <span className="font-medium text-neutral-400">Belum ada metadata yang cocok.</span>
            <p className="text-[11px] text-neutral-500 max-w-sm">
              Klik tombol <strong>"Buat Metadata Otomatis Real (s/d 200)"</strong> di atas untuk membuat puluhan identitas video dengan data kamera dan GPS asli.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-neutral-800 bg-neutral-950/70 text-neutral-400 font-semibold text-[11px]">
                  <th className="py-3 px-3 w-10 text-center">#</th>
                  <th className="py-3 px-3">Judul & ISRC Master</th>
                  <th className="py-3 px-3">Kamera Perekam</th>
                  <th className="py-3 px-3">Lokasi GPS Nyata</th>
                  <th className="py-3 px-3">Hak Cipta & URL Lisensi</th>
                  <th className="py-3 px-3">Bahasa</th>
                  <th className="py-3 px-3 text-center">Status</th>
                  <th className="py-3 px-3 text-right">Rincian / Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-800/60">
                {filteredList.map((item, idx) => (
                  <tr
                    key={item.id}
                    className={`hover:bg-neutral-850/50 transition-colors ${
                      item.isUsed ? 'bg-neutral-950/30 opacity-70' : ''
                    }`}
                  >
                    <td className="py-3 px-3 text-center font-mono text-[11px] text-neutral-500">
                      {idx + 1}
                    </td>

                    <td className="py-3 px-3">
                      <div className="flex flex-col max-w-xs">
                        <span className="font-bold text-neutral-100 truncate text-[12px]">{item.title}</span>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="px-1.5 py-0.2 bg-amber-500/10 text-amber-300 border border-amber-500/30 rounded text-[10px] font-mono">
                            {item.isrcCode || 'US-LPZ-26'}
                          </span>
                          <span className="text-[11px] text-neutral-400 truncate">{item.artist}</span>
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-3">
                      <div className="flex flex-col text-[11px] max-w-[180px]">
                        <span className="font-semibold text-neutral-200 flex items-center gap-1">
                          <Camera className="w-3 h-3 text-cyan-400 shrink-0" />
                          <span className="truncate">{item.cameraMake} {item.cameraModel}</span>
                        </span>
                        <span className="text-[10px] text-neutral-400 truncate mt-0.5">{item.lensModel}</span>
                      </div>
                    </td>

                    <td className="py-3 px-3">
                      <div className="flex flex-col text-[11px] max-w-[190px]">
                        <span className="font-semibold text-neutral-200 flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-emerald-400 shrink-0" />
                          <span className="truncate">{item.gpsLocation}</span>
                        </span>
                        <span className="text-[10px] text-neutral-500 font-mono truncate mt-0.5">{item.gpsCoordinates}</span>
                      </div>
                    </td>

                    <td className="py-3 px-3">
                      <div className="flex flex-col text-[11px] max-w-[180px]">
                        <span className="font-semibold text-neutral-300 truncate">{item.copyright}</span>
                        <span className="text-[10px] text-cyan-400 truncate mt-0.5 flex items-center gap-0.5">
                          <ShieldCheck className="w-2.5 h-2.5" />
                          <span>{item.copyrightUrl}</span>
                        </span>
                      </div>
                    </td>

                    <td className="py-3 px-3">
                      <span className="px-2 py-0.5 bg-neutral-800 text-neutral-300 rounded text-[10px] font-mono border border-neutral-700 whitespace-nowrap">
                        {item.language?.toUpperCase() || 'IND'}
                      </span>
                    </td>

                    <td className="py-3 px-3 text-center">
                      <button
                        onClick={() => onUpdateMetadata(item.id, { isUsed: !item.isUsed })}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold transition-colors ${
                          item.isUsed
                            ? 'bg-neutral-800 text-neutral-400 hover:text-white'
                            : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/30'
                        }`}
                        title="Klik untuk mengubah status terpakai secara manual"
                      >
                        {item.isUsed ? (
                          <>
                            <Clock className="w-3 h-3" />
                            <span>Terpakai</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                            <span>Siap Suntik</span>
                          </>
                        )}
                      </button>
                    </td>

                    <td className="py-3 px-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => setSelectedItemDetail(item)}
                          className="p-1.5 text-neutral-400 hover:text-cyan-300 rounded hover:bg-neutral-800 transition-colors"
                          title="Lihat Rincian Lengkap Metadata"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => copyMetadataDetails(item)}
                          className="p-1.5 text-neutral-400 hover:text-white rounded hover:bg-neutral-800 transition-colors"
                          title="Salin Rincian Metadata"
                        >
                          {copiedId === item.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>

                        <button
                          onClick={() => onRemoveMetadata(item.id)}
                          className="p-1.5 text-neutral-400 hover:text-red-400 rounded hover:bg-neutral-800 transition-colors"
                          title="Hapus Metadata"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ============================================================== */}
      {/* MODAL 1: BATCH GENERATOR REAL DATA (HINGGA 200 METADATA)       */}
      {/* ============================================================== */}
      {isGeneratorModalOpen && (
        <div className="fixed inset-0 z-50 bg-neutral-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="relative w-full max-w-2xl bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl p-6 flex flex-col gap-4 text-xs">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-amber-500/20 text-amber-400 rounded-lg">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Generator Otomatis Metadata Real (Loopizz Pro)</h3>
                  <p className="text-[11px] text-neutral-400">
                    Otomatis generate hingga 200 identitas otentik lengkap dengan data kamera cinema, koordinat GPS real, dan ISRC bebas copyright.
                  </p>
                </div>
              </div>

              <button
                onClick={() => setIsGeneratorModalOpen(false)}
                className="text-neutral-400 hover:text-white px-2 py-1 rounded bg-neutral-800"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Jumlah Generate */}
              <div className="flex flex-col gap-1.5">
                <div className="flex justify-between items-center text-neutral-300 font-semibold">
                  <span>Jumlah Metadata Dibuat:</span>
                  <span className="font-mono text-amber-400 font-bold text-sm">{batchCount} data</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={200}
                  value={batchCount}
                  onChange={(e) => setBatchCount(parseInt(e.target.value) || 20)}
                  className="w-full h-1.5 bg-neutral-800 rounded accent-amber-500 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-neutral-500 font-mono">
                  <span>1</span>
                  <span>50</span>
                  <span>100</span>
                  <span>150</span>
                  <span>200 (Maks)</span>
                </div>
              </div>

              {/* Tema Gaya Musik */}
              <div className="flex flex-col gap-1.5">
                <span className="text-neutral-300 font-semibold">Pilih Tema & Mood:</span>
                <select
                  value={batchTheme}
                  onChange={(e) => setBatchTheme(e.target.value as any)}
                  className="bg-neutral-950 border border-neutral-700 text-neutral-200 rounded-lg px-3 py-2 text-xs"
                >
                  <option value="lofi">Lo-Fi Study & Chill Coffee Beats</option>
                  <option value="ambient">Deep Meditation & Ethereal Space</option>
                  <option value="synthwave">Retro Synthwave & Neon Outrun</option>
                  <option value="coffee">Cozy Bookstore & Acoustic Jazz</option>
                  <option value="nature">Rainforest, River & Campfire Waves</option>
                  <option value="cyber">Cyberpunk Matrix & IDM Electronic</option>
                </select>
              </div>

              {/* Pilihan Bahasa Real */}
              <div className="flex flex-col gap-1.5">
                <span className="text-neutral-300 font-semibold flex items-center gap-1">
                  <Globe className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Bahasa Metadata:</span>
                </span>
                <select
                  value={batchLanguage}
                  onChange={(e) => setBatchLanguage(e.target.value as any)}
                  className="bg-neutral-950 border border-neutral-700 text-neutral-200 rounded-lg px-3 py-2 text-xs"
                >
                  <option value="id">Bahasa Indonesia (id-ID / ind)</option>
                  <option value="en">English - US & Global (en-US / eng)</option>
                  <option value="ja">Japanese - Nihongo (ja-JP / jpn)</option>
                </select>
              </div>

              {/* Base Artist */}
              <div className="flex flex-col gap-1.5">
                <span className="text-neutral-300 font-semibold">Nama Artis / Kreator Utama:</span>
                <input
                  type="text"
                  value={baseArtist}
                  onChange={(e) => setBaseArtist(e.target.value)}
                  className="px-3 py-1.5 bg-neutral-950 border border-neutral-700 rounded-lg text-white"
                />
              </div>

              {/* Base Publisher */}
              <div className="flex flex-col gap-1.5">
                <span className="text-neutral-300 font-semibold">Penerbit / Publisher:</span>
                <input
                  type="text"
                  value={basePublisher}
                  onChange={(e) => setBasePublisher(e.target.value)}
                  className="px-3 py-1.5 bg-neutral-950 border border-neutral-700 rounded-lg text-white"
                />
              </div>

              {/* Base Genre */}
              <div className="flex flex-col gap-1.5">
                <span className="text-neutral-300 font-semibold">Genre Utama:</span>
                <input
                  type="text"
                  value={baseGenre}
                  onChange={(e) => setBaseGenre(e.target.value)}
                  className="px-3 py-1.5 bg-neutral-950 border border-neutral-700 rounded-lg text-white"
                />
              </div>

              {/* Base Copyright */}
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <span className="text-neutral-300 font-semibold">Pernyataan Hak Cipta (Copyright Notice):</span>
                <input
                  type="text"
                  value={baseCopyright}
                  onChange={(e) => setBaseCopyright(e.target.value)}
                  className="px-3 py-1.5 bg-neutral-950 border border-neutral-700 rounded-lg text-white text-[11px]"
                />
              </div>
            </div>

            <div className="p-3 bg-neutral-950 border border-neutral-800 rounded-xl flex items-center justify-between">
              <div className="flex items-center gap-2 text-[11px] text-neutral-400">
                <Info className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  Otomatis menyuntikkan <strong>Kamera Sony/Canon/RED</strong>, <strong>GPS ISO 6709</strong>, <strong>ISRC</strong>, dan <strong>URL Lisensi</strong> unik pada setiap item.
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setIsGeneratorModalOpen(false)}
                  className="px-3 py-1.5 rounded-lg text-neutral-400 hover:text-white"
                >
                  Batal
                </button>
                <button
                  onClick={handleGenerateBatch}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold rounded-lg transition-colors shadow-sm"
                >
                  Generate {batchCount} Metadata Sekarang
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL 2: DETAIL METADATA LENGKAP                               */}
      {/* ============================================================== */}
      {selectedItemDetail && (
        <div className="fixed inset-0 z-50 bg-neutral-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="relative w-full max-w-2xl bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl p-6 flex flex-col gap-4 text-xs">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
                <h3 className="text-base font-bold text-white truncate max-w-md">
                  Rincian Metadata: {selectedItemDetail.title}
                </h3>
              </div>
              <button
                onClick={() => setSelectedItemDetail(null)}
                className="text-neutral-400 hover:text-white px-2 py-1 rounded bg-neutral-800"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[60vh] overflow-y-auto pr-1">
              {/* 1 & 2. Judul & Artis */}
              <div className="p-3 bg-neutral-950 rounded-xl border border-neutral-800 flex flex-col gap-1">
                <span className="text-[10px] text-amber-400 uppercase font-bold tracking-wider">1. Judul & 2. Artis/Author</span>
                <span className="font-bold text-white text-sm">{selectedItemDetail.title}</span>
                <span className="text-neutral-300 font-medium">Artis: {selectedItemDetail.artist}</span>
                <span className="text-neutral-500 text-[10px]">Album: {selectedItemDetail.album} &middot; ISRC: {selectedItemDetail.isrcCode}</span>
              </div>

              {/* 3 & 4. Deskripsi & Genre */}
              <div className="p-3 bg-neutral-950 rounded-xl border border-neutral-800 flex flex-col gap-1">
                <span className="text-[10px] text-amber-400 uppercase font-bold tracking-wider">3. Deskripsi & 4. Genre</span>
                <span className="px-2 py-0.5 bg-neutral-800 text-neutral-200 rounded text-[11px] font-semibold w-fit border border-neutral-700">
                  Genre: {selectedItemDetail.genre}
                </span>
                <span className="text-neutral-400 text-[11px] italic mt-1 line-clamp-2">{selectedItemDetail.description}</span>
              </div>

              {/* 5. Tanggal Perekaman */}
              <div className="p-3 bg-neutral-950 rounded-xl border border-neutral-800 flex flex-col gap-1">
                <span className="text-[10px] text-amber-400 uppercase font-bold tracking-wider">5. Tanggal Perekaman</span>
                <span className="font-bold text-white text-sm font-mono">{selectedItemDetail.recordingDate || selectedItemDetail.date}</span>
                <span className="text-neutral-400 text-[10px] font-mono">Timestamp: {selectedItemDetail.creationTime}</span>
              </div>

              {/* 6. Kamera untuk Merekam */}
              <div className="p-3 bg-neutral-950 rounded-xl border border-neutral-800 flex flex-col gap-1">
                <span className="text-[10px] text-cyan-400 uppercase font-bold tracking-wider flex items-center gap-1">
                  <Camera className="w-3.5 h-3.5" /> 6. Kamera untuk Merekam
                </span>
                <span className="font-semibold text-white">{selectedItemDetail.camera || `${selectedItemDetail.cameraMake} ${selectedItemDetail.cameraModel}`}</span>
                <span className="text-neutral-300 text-[11px]">Lensa: {selectedItemDetail.lensModel}</span>
                <span className="text-neutral-500 text-[10px] font-mono">Serial: {selectedItemDetail.cameraSerial}</span>
              </div>

              {/* 7. Encoder */}
              <div className="p-3 bg-neutral-950 rounded-xl border border-neutral-800 flex flex-col gap-1">
                <span className="text-[10px] text-amber-400 uppercase font-bold tracking-wider flex items-center gap-1">
                  <Cpu className="w-3.5 h-3.5" /> 7. Encoder Software
                </span>
                <span className="font-mono text-neutral-200 text-[11px] break-all">{selectedItemDetail.encoder}</span>
                <span className="text-neutral-500 text-[10px]">Digital Workstation: {selectedItemDetail.software}</span>
              </div>

              {/* 8. GPS */}
              <div className="p-3 bg-neutral-950 rounded-xl border border-neutral-800 flex flex-col gap-1">
                <span className="text-[10px] text-emerald-400 uppercase font-bold tracking-wider flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5" /> 8. GPS Koordinat Nyata (ISO 6709)
                </span>
                <span className="font-semibold text-white">{selectedItemDetail.gpsLocation}</span>
                <span className="text-neutral-400 text-[11px] font-mono">{selectedItemDetail.gpsCoordinates}</span>
                <span className="text-neutral-500 text-[10px]">{selectedItemDetail.city}, {selectedItemDetail.country}</span>
              </div>

              {/* 9. Hak Cipta & 10. URL */}
              <div className="p-3 bg-neutral-950 rounded-xl border border-neutral-800 flex flex-col gap-1 sm:col-span-2">
                <span className="text-[10px] text-amber-400 uppercase font-bold tracking-wider flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" /> 9. Hak Cipta & 10. URL Lisensi Resmi
                </span>
                <span className="text-neutral-200 font-medium">{selectedItemDetail.copyright}</span>
                <div className="flex items-center gap-1 text-cyan-400 font-mono text-[11px] mt-0.5">
                  <ExternalLink className="w-3 h-3 shrink-0" />
                  <span className="truncate">{selectedItemDetail.url || selectedItemDetail.copyrightUrl}</span>
                </div>
                <span className="text-neutral-500 text-[10px]">Penerbit Hak Cipta: {selectedItemDetail.publisher}</span>
              </div>

              {/* 11. Bahasa */}
              <div className="p-3 bg-neutral-950 rounded-xl border border-neutral-800 flex flex-col gap-1 sm:col-span-2">
                <span className="text-[10px] text-amber-400 uppercase font-bold tracking-wider flex items-center gap-1">
                  <Globe className="w-3.5 h-3.5" /> 11. Bahasa (Language ISO 639-2)
                </span>
                <span className="text-neutral-200 font-semibold">{selectedItemDetail.languageLabel} &middot; Kode: [{selectedItemDetail.language?.toUpperCase()}]</span>
                <span className="text-neutral-500 text-[10px]">Disematkan ke header container dan stream video/audio untuk proteksi algoritma platform.</span>
              </div>
            </div>

            <div className="flex justify-between items-center pt-2 border-t border-neutral-800">
              <button
                onClick={() => copyMetadataDetails(selectedItemDetail)}
                className="flex items-center gap-1 px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-white rounded-lg text-xs"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Salin Seluruh Metadata</span>
              </button>

              <button
                onClick={() => setSelectedItemDetail(null)}
                className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold rounded-lg text-xs"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL 3: INPUT MANUAL LENGKAP                                 */}
      {/* ============================================================== */}
      {isManualModalOpen && (
        <div className="fixed inset-0 z-50 bg-neutral-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="relative w-full max-w-xl bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl p-6 flex flex-col gap-4 text-xs">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Plus className="w-4 h-4 text-amber-400" />
                <span>Tambah Metadata Manual Lengkap</span>
              </h3>
              <button
                onClick={() => setIsManualModalOpen(false)}
                className="text-neutral-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <div className="flex flex-col gap-3 max-h-[60vh] overflow-y-auto pr-1">
              <div className="flex flex-col gap-1">
                <span className="font-semibold text-neutral-300">Judul Video:</span>
                <input
                  type="text"
                  value={manualTitle}
                  onChange={(e) => setManualTitle(e.target.value)}
                  placeholder="Misal: Midnight Coffee Session - Relaxing Lofi Loop in Kyoto"
                  className="px-3 py-1.5 bg-neutral-950 border border-neutral-700 rounded-lg text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <span className="font-semibold text-neutral-300">Artis / Author:</span>
                  <input
                    type="text"
                    value={manualArtist}
                    onChange={(e) => setManualArtist(e.target.value)}
                    className="px-3 py-1.5 bg-neutral-950 border border-neutral-700 rounded-lg text-white"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <span className="font-semibold text-neutral-300">Genre:</span>
                  <input
                    type="text"
                    value={manualGenre}
                    onChange={(e) => setManualGenre(e.target.value)}
                    className="px-3 py-1.5 bg-neutral-950 border border-neutral-700 rounded-lg text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <span className="font-semibold text-neutral-300">Kamera Perekam:</span>
                  <input
                    type="text"
                    value={manualCameraModel}
                    onChange={(e) => setManualCameraModel(e.target.value)}
                    className="px-3 py-1.5 bg-neutral-950 border border-neutral-700 rounded-lg text-white"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <span className="font-semibold text-neutral-300">Lensa:</span>
                  <input
                    type="text"
                    value={manualLensModel}
                    onChange={(e) => setManualLensModel(e.target.value)}
                    className="px-3 py-1.5 bg-neutral-950 border border-neutral-700 rounded-lg text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <span className="font-semibold text-neutral-300">Lokasi GPS Nyata:</span>
                  <input
                    type="text"
                    value={manualGpsLocation}
                    onChange={(e) => setManualGpsLocation(e.target.value)}
                    className="px-3 py-1.5 bg-neutral-950 border border-neutral-700 rounded-lg text-white"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <span className="font-semibold text-neutral-300">Koordinat ISO 6709:</span>
                  <input
                    type="text"
                    value={manualGpsCoordinates}
                    onChange={(e) => setManualGpsCoordinates(e.target.value)}
                    className="px-3 py-1.5 bg-neutral-950 border border-neutral-700 rounded-lg text-white font-mono"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <span className="font-semibold text-neutral-300">Pernyataan Hak Cipta & URL Lisensi:</span>
                <input
                  type="text"
                  value={manualCopyright}
                  onChange={(e) => setManualCopyright(e.target.value)}
                  className="px-3 py-1.5 bg-neutral-950 border border-neutral-700 rounded-lg text-white text-[11px]"
                />
                <input
                  type="text"
                  value={manualCopyrightUrl}
                  onChange={(e) => setManualCopyrightUrl(e.target.value)}
                  className="px-3 py-1 bg-neutral-950 border border-neutral-700 rounded text-cyan-400 font-mono text-[10px]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <span className="font-semibold text-neutral-300">Tags (Pisahkan dengan koma):</span>
                <input
                  type="text"
                  value={manualTags}
                  onChange={(e) => setManualTags(e.target.value)}
                  className="px-3 py-1.5 bg-neutral-950 border border-neutral-700 rounded-lg text-white"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-neutral-800">
              <button
                onClick={() => setIsManualModalOpen(false)}
                className="px-3 py-1.5 text-neutral-400 hover:text-white"
              >
                Batal
              </button>
              <button
                onClick={handleAddManual}
                className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold rounded-lg transition-colors"
              >
                Simpan Metadata
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
