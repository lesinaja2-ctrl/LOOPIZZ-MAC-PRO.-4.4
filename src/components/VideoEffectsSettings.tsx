import React from 'react';
import { Wand2, Repeat, Zap, Film, Sparkles, Sliders } from 'lucide-react';
import { VideoEffectsConfig, ParticleType, VideoFilterStyle } from '../types';

interface VideoEffectsSettingsProps {
  effects: VideoEffectsConfig;
  onChange: (updated: Partial<VideoEffectsConfig>) => void;
}

export const VideoEffectsSettings: React.FC<VideoEffectsSettingsProps> = ({ effects, onChange }) => {
  const particleTypes: { id: ParticleType; label: string; desc: string; icon: string }[] = [
    { id: 'none', label: 'Tanpa Partikel', desc: 'Bersih tanpa partikel', icon: '🚫' },
    { id: 'diamond_sparkles', label: 'Kilau Berlian Cerah', desc: 'Bintang 4-sisi berkilau tajam & jernih', icon: '💎' },
    { id: 'rainbow_glitter', label: 'Glitter Pelangi Cerah', desc: 'Taburan glitter warna-warni sangat cerah', icon: '🌈' },
    { id: 'sunbeam_sparkles', label: 'Cahaya Emas Berkilau', desc: 'Kilau emas & sinar hangat super terang', icon: '✨' },
    { id: 'fireworks_burst', label: 'Kembang Api Mini', desc: 'Percikan kembang api warna-warni meriah', icon: '🎆' },
    { id: 'neon_confetti', label: 'Konfeti Pesta Cerah', desc: 'Konfeti warna terang melayang berputar', icon: '🎉' },
    { id: 'electric_plasma', label: 'Kilat Plasma Neon', desc: 'Bola energi cyan-magenta & percikan kilat', icon: '⚡' },
    { id: 'crystal_prism', label: 'Kristal Prisma', desc: 'Pecahan kristal cahaya berkilau jernih', icon: '💠' },
    { id: 'cyber_hearts', label: 'Hati Neon Berkilau', desc: 'Hati pink-magenta neon cerah menyala', icon: '💗' },
    { id: 'magic_fairy_dust', label: 'Serbuk Peri Ajaib', desc: 'Serbuk magis pastel-neon penuh bintang', icon: '🧚' },
    { id: 'solar_flares', label: 'Bola Cahaya Matahari', desc: 'Bokeh emas-oranye cerah bersinar hangat', icon: '🌞' },
    { id: 'rain', label: 'Rintik Hujan (Rain)', desc: 'Tetesan air hujan jatuh lembut', icon: '🌧️' },
    { id: 'snow', label: 'Salju Halus (Snow)', desc: 'Serpihan salju melayang santai', icon: '❄️' },
    { id: 'sakura_petals', label: 'Kelopak Sakura', desc: 'Bunga sakura Jepang melayang', icon: '🌸' },
    { id: 'falling_leaves', label: 'Daun Gugur (Autumn)', desc: 'Daun maple merah oranye gugur', icon: '🍁' },
    { id: 'floating_hearts', label: 'Floating Hearts', desc: 'Hati melayang romantis lo-fi', icon: '💖' },
    { id: 'fire_embers', label: 'Bara Api (Embers)', desc: 'Percikan bara api unggun terbang', icon: '🔥' },
    { id: 'matrix_rain', label: 'Matrix Code Rain', desc: 'Hujan kode digital cyber hijau', icon: '💻' },
    { id: 'cosmic_meteors', label: 'Cosmic Meteors', desc: 'Komet dan meteor meluncur', icon: '☄️' },
    { id: 'floating_bubbles', label: 'Floating Bubbles', desc: 'Gelembung sabun warna-warni', icon: '🫧' },
    { id: 'dust_stars', label: 'Debu Kosmik / Stars', desc: 'Partikel bintang angkasa berkilau', icon: '⭐' },
    { id: 'dreamy_bokeh', label: 'Dreamy Bokeh', desc: 'Lingkaran blur cahaya lembut', icon: '🔮' },
    { id: 'fireflies', label: 'Kunang-Kunang', desc: 'Cahaya alami malam hari', icon: '🦗' },
    { id: 'sparkle_stars', label: 'Sparkle Twinkle', desc: 'Bintang berkedip halus romantis', icon: '🌟' },
    { id: 'golden_dust', label: 'Golden Sun Dust', desc: 'Debu emas melayang di sinar matahari', icon: '☀️' },
    { id: 'aurora_orb', label: 'Aurora Orbs', desc: 'Bola cahaya aurora lembut berdenyut', icon: '🌌' },
    { id: 'dandelion_seeds', label: 'Biji Dandelion', desc: 'Serat putih melayang tertiup angin', icon: '🌬️' },
    { id: 'lavender_petals', label: 'Kelopak Lavender', desc: 'Kelopak bunga ungu bergoyang santai', icon: '🪻' },
    { id: 'floating_lanterns', label: 'Lentera Langit', desc: 'Lentera hangat bercahaya naik pelan', icon: '🏮' },
    { id: 'raindrops_glass', label: 'Embun Kaca', desc: 'Tetesan embun lembut di lensa/kaca', icon: '💧' },
    { id: 'mystic_fog', label: 'Kabut Halus (Mist)', desc: 'Kabut tipis menyatu penuh suasana', icon: '🌫️' },
    { id: 'prism_bokeh', label: 'Prism Lens Bokeh', desc: 'Bokeh kamera warna-warni sinematik', icon: '🎡' },
    { id: 'galaxy_nebula', label: 'Debu Nebula', desc: 'Partikel bintang ungu-biru kosmik', icon: '🪐' },
    { id: 'neon_sparks', label: 'Cyber Neon Sparks', desc: 'Percikan cahaya neon cyan-magenta', icon: '🌩️' },
    { id: 'ash_embers', label: 'Abu Sinematik', desc: 'Serpihan abu kelabu melayang dramatis', icon: '🌑' },
    { id: 'butterfly_glow', label: 'Kupu-Kupu Cahaya', desc: 'Kelip cahaya lembut melayang malam', icon: '🦋' },
  ];

  const filterStyles: { id: VideoFilterStyle; label: string; desc: string }[] = [
    { id: 'none', label: 'Normal (Original)', desc: 'Warna asli tanpa filter' },
    { id: 'warm_lofi', label: 'Warm Lo-Fi Gold', desc: 'Nuansa hangat cokelat emas kamar belajar' },
    { id: 'teal_orange', label: 'Cinematic Teal-Orange', desc: 'Grading film Hollywood teal & orange' },
    { id: 'cyberpunk_neon', label: 'Cyberpunk Neon', desc: 'Kontras neon magenta & cyan tajam' },
    { id: 'dreamy_glow', label: 'Dreamy Soft Glow', desc: 'Difusi cahaya berkilau ethereal' },
    { id: 'sunset_golden', label: 'Sunset Golden Hour', desc: 'Pencahayaan senja temaram magis' },
    { id: 'anime_vibrant', label: 'Anime Makoto Style', desc: 'Langit biru cerah saturasi tinggi' },
    { id: 'vintage_polaroid', label: 'Vintage Polaroid 1980', desc: 'Tone foto cetak jadul nostalgia' },
    { id: 'film_grain', label: 'Analog Film 35mm Grain', desc: 'Tekstur grain film analog berkarakter' },
    { id: 'vhs_glitch', label: 'Retro VHS Tape Glitch', desc: 'Garis scanline & static kaset pita' },
    { id: 'crt_scanlines', label: 'CRT Monitor Scanlines', desc: 'Layar tabung arcade retro' },
    { id: 'noir_monochrome', label: 'Noir Monochrome', desc: 'Hitam putih dramatis kontras tinggi' },
    { id: 'chromatic_aberration', label: 'Chromatic RGB Split', desc: 'Pemisahan tepi warna 3D glitch' },
  ];

  return (
    <div className="flex flex-col gap-3.5 p-3.5 bg-neutral-900 border border-neutral-800 rounded-xl">
      {/* 4a. Fitur Seamless Transitions */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-neutral-800 rounded-md text-amber-400">
            <Repeat className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs font-semibold text-neutral-100">4a. Fitur Seamless (Transisi Halus)</h3>
            <p className="text-[10px] text-neutral-400">Pengaturan crossfade video & audio agar looping tidak patah</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 p-2.5 bg-neutral-950/60 border border-neutral-800 rounded-lg text-xs">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={effects.seamlessTransition}
              onChange={(e) => onChange({ seamlessTransition: e.target.checked })}
              className="rounded bg-neutral-800 border-neutral-700 text-amber-500 focus:ring-0"
            />
            <span className="text-neutral-200 text-[11px]">Video Seamless Crossfade</span>
          </label>

          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={effects.audioCrossfade}
              onChange={(e) => onChange({ audioCrossfade: e.target.checked })}
              className="rounded bg-neutral-800 border-neutral-700 text-amber-500 focus:ring-0"
            />
            <span className="text-neutral-200 text-[11px]">Audio Zero-Click Loop</span>
          </label>

          <label className="col-span-2 flex items-center gap-2 cursor-pointer pt-1 border-t border-neutral-800/70">
            <input
              type="checkbox"
              checked={Boolean(effects.introSeamlessTransition)}
              onChange={(e) => onChange({ introSeamlessTransition: e.target.checked })}
              className="rounded bg-neutral-800 border-neutral-700 text-cyan-400 focus:ring-0"
            />
            <span className="text-cyan-200 text-[11px] font-medium">
              Seamless Transisi Intro &rarr; Video Utama
            </span>
          </label>

          {/* Crossfade Duration Slider */}
          <div className="col-span-2 flex flex-col gap-1 pt-1.5 border-t border-neutral-800">
            <div className="flex justify-between text-neutral-400 text-[11px]">
              <span>Durasi Transisi Crossfade Loop:</span>
              <span className="font-mono text-white">{effects.crossfadeDuration} detik</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={4.0}
              step={0.5}
              value={effects.crossfadeDuration}
              onChange={(e) => onChange({ crossfadeDuration: parseFloat(e.target.value) })}
              className="w-full h-1 bg-neutral-800 rounded accent-amber-500"
            />
          </div>

          {effects.introSeamlessTransition && (
            <div className="col-span-2 flex flex-col gap-1 pt-1.5 border-t border-neutral-800/70">
              <div className="flex justify-between text-cyan-300/90 text-[11px]">
                <span>Durasi Crossfade Intro &rarr; Video Utama:</span>
                <span className="font-mono text-cyan-200">
                  {effects.introCrossfadeDuration ?? effects.crossfadeDuration} detik
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={4.0}
                step={0.5}
                value={effects.introCrossfadeDuration ?? effects.crossfadeDuration}
                onChange={(e) => onChange({ introCrossfadeDuration: parseFloat(e.target.value) })}
                className="w-full h-1 bg-neutral-800 rounded accent-cyan-400"
              />
            </div>
          )}
        </div>
      </div>

      {/* 4e. Efek Partikel Video (Banyak Pilihan) */}
      <div className="flex flex-col gap-2.5 pt-2 border-t border-neutral-800">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-1.5 bg-neutral-800 rounded-md text-cyan-400">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs font-semibold text-neutral-100">4e. Efek Partikel Video ({particleTypes.length} Pilihan)</h3>
              <p className="text-[10px] text-neutral-400">Kilau berlian, glitter pelangi, cahaya emas, konfeti, plasma neon, hujan &amp; lainnya</p>
            </div>
          </div>
        </div>

        {/* Particles Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-[220px] overflow-y-auto pr-1">
          {particleTypes.map((pt) => {
            const isSelected = effects.particleType === pt.id;
            return (
              <button
                key={pt.id}
                onClick={() => onChange({ particleType: pt.id })}
                className={`p-2 rounded-lg border text-left transition-all ${
                  isSelected
                    ? 'bg-neutral-800 border-cyan-500/80 shadow-sm'
                    : 'bg-neutral-950/40 border-neutral-800 hover:border-neutral-700'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <span className="text-sm">{pt.icon}</span>
                  <span className={`text-xs font-semibold truncate ${isSelected ? 'text-cyan-300' : 'text-neutral-200'}`}>
                    {pt.label}
                  </span>
                </div>
                <span className="block text-[10px] text-neutral-500 truncate mt-0.5">{pt.desc}</span>
              </button>
            );
          })}
        </div>

        {effects.particleType !== 'none' && (
          <div className="grid grid-cols-2 gap-3 pt-1 text-xs">
            <div className="flex flex-col gap-1">
              <div className="flex justify-between text-neutral-400 text-[10px]">
                <span>Kepadatan Partikel:</span>
                <span className="font-mono text-white">{effects.particleDensity}x</span>
              </div>
              <input
                type="range"
                min={1}
                max={5}
                value={effects.particleDensity}
                onChange={(e) => onChange({ particleDensity: parseInt(e.target.value) })}
                className="w-full h-1 bg-neutral-800 rounded accent-cyan-400"
              />
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex justify-between text-neutral-400 text-[10px]">
                <span>Kecepatan Gerak:</span>
                <span className="font-mono text-white">{effects.particleSpeed}x</span>
              </div>
              <input
                type="range"
                min={0.25}
                max={2.5}
                step={0.25}
                value={effects.particleSpeed}
                onChange={(e) => onChange({ particleSpeed: parseFloat(e.target.value) })}
                className="w-full h-1 bg-neutral-800 rounded accent-cyan-400"
              />
            </div>
          </div>
        )}
      </div>

      {/* 4e. Filter & Efek Video (Grading) */}
      <div className="flex flex-col gap-2.5 pt-2 border-t border-neutral-800">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-1.5 bg-neutral-800 rounded-md text-amber-400">
              <Film className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs font-semibold text-neutral-100">Efek & Filter Video ({filterStyles.length} Pilihan)</h3>
              <p className="text-[10px] text-neutral-400">Color grading LUT, VHS glitch, anime, polaroid, CRT monitor</p>
            </div>
          </div>
        </div>

        {/* Filter Styles Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-[170px] overflow-y-auto pr-1">
          {filterStyles.map((f) => {
            const isSelected = effects.filterStyle === f.id;
            return (
              <button
                key={f.id}
                onClick={() => onChange({ filterStyle: f.id })}
                className={`p-2 rounded-lg border text-left transition-all ${
                  isSelected
                    ? 'bg-neutral-800 border-amber-500/80 shadow-sm'
                    : 'bg-neutral-950/40 border-neutral-800 hover:border-neutral-700'
                }`}
              >
                <span className={`block text-xs font-semibold truncate ${isSelected ? 'text-amber-300' : 'text-neutral-200'}`}>
                  {f.label}
                </span>
                <span className="block text-[10px] text-neutral-500 truncate mt-0.5">{f.desc}</span>
              </button>
            );
          })}
        </div>

        {/* Beat Motion & Vignette */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs">
          <div className="p-2 bg-neutral-950/60 border border-neutral-800 rounded-lg flex flex-col gap-2">
            <label className="flex items-center justify-between cursor-pointer">
              <div className="flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-amber-400" />
                <span className="text-[11px] font-medium text-neutral-200">Motion Zoom Beat</span>
              </div>
              <input
                type="checkbox"
                checked={effects.beatReactiveZoom}
                onChange={(e) => onChange({ beatReactiveZoom: e.target.checked })}
                className="rounded bg-neutral-800 border-neutral-700 text-amber-500 focus:ring-0"
              />
            </label>
            {effects.beatReactiveZoom && (
              <div className="flex flex-col gap-1 pt-1 border-t border-neutral-800/80">
                <div className="flex justify-between text-[10px] text-neutral-400">
                  <span>Kekuatan Zoom Beat:</span>
                  <span className="font-mono text-amber-300">
                    +{Math.round(((effects.beatZoomIntensity || 1.06) - 1) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={1.02}
                  max={1.15}
                  step={0.01}
                  value={effects.beatZoomIntensity || 1.06}
                  onChange={(e) => onChange({ beatZoomIntensity: parseFloat(e.target.value) })}
                  className="w-full h-1 bg-neutral-800 rounded accent-amber-400"
                />
              </div>
            )}
          </div>

          <label className="p-2 bg-neutral-950/60 border border-neutral-800 rounded-lg flex items-center justify-between cursor-pointer self-start">
            <span className="text-[11px] font-medium text-neutral-200">Vignette Bayangan Tepi</span>
            <input
              type="checkbox"
              checked={effects.vignette}
              onChange={(e) => onChange({ vignette: e.target.checked })}
              className="rounded bg-neutral-800 border-neutral-700 text-amber-500 focus:ring-0"
            />
          </label>
        </div>
      </div>
    </div>
  );
};
