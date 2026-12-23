/** The film looks people can choose from. The colours themselves are in the shader, see webglRenderer.ts. */

export interface FilmEmulation {
  id: string
  name: string
  description: string
  category: string
}

export const FILM_EMULATIONS: FilmEmulation[] = [
  { id: 'koji', name: 'Koji', description: 'Warm cinematic film', category: 'classic' },
  { id: 'tokyo', name: 'Tokyo', description: 'Cool urban teal', category: 'classic' },
  { id: 'portra', name: 'Portra', description: 'Soft warm portrait', category: 'classic' },
  { id: 'velvia', name: 'Velvia', description: 'Vivid saturated', category: 'classic' },
  { id: 'superia', name: 'Superia', description: 'Cool disposable', category: 'classic' },
  { id: 'aura', name: 'Aura', description: 'Dreamy pastel glow', category: 'classic' },
  { id: 'havana', name: 'Havana', description: 'Warm tropical', category: 'trending' },
  { id: 'berlin', name: 'Berlin', description: 'Cool muted European', category: 'trending' },
  { id: 'seoul', name: 'Seoul', description: 'Soft K-drama aesthetic', category: 'trending' },
  { id: 'paris', name: 'Paris', description: 'Romantic warm golden', category: 'trending' },
  { id: 'bali', name: 'Bali', description: 'Tropical vibrant', category: 'trending' },
  { id: 'nordic', name: 'Nordic', description: 'Desaturated cool blue', category: 'trending' },
  { id: 'retroVhs', name: 'Retro VHS', description: 'VHS retro look', category: 'trending' },
  { id: 'disposable', name: 'Disposable', description: 'Disposable camera', category: 'trending' },
  { id: 'cyberpunk', name: 'Cyberpunk', description: 'Neon aesthetic', category: 'trending' },
  { id: 'sunsetBlvd', name: 'Sunset Blvd', description: 'Extreme golden hour', category: 'trending' },
  { id: 'filmNoir', name: 'Film Noir', description: 'Classic B&W with warmth', category: 'trending' },
  { id: 'pastelPop', name: 'Pastel Pop', description: 'Pastel aesthetic', category: 'trending' },
  { id: 'chrome', name: 'Chrome', description: 'Metallic chrome look', category: 'trending' },
  { id: 'matte', name: 'Matte', description: 'Matte flat look', category: 'trending' },
  { id: 'infrared', name: 'Infrared', description: 'False color infrared', category: 'trending' },
  { id: 'moody', name: 'Moody', description: 'Dark atmospheric', category: 'trending' },
  { id: 'golden', name: 'Golden', description: 'Warm golden glow', category: 'trending' },
  { id: 'faded', name: 'Faded', description: 'Heavily faded vintage', category: 'trending' },
  { id: 'neon', name: 'Neon', description: 'Vivid neon colors', category: 'trending' },
  { id: 'cinematic', name: 'Cinematic', description: 'Teal-orange Hollywood', category: 'trending' },
  { id: 'polaroid', name: 'Polaroid', description: 'Instant camera feel', category: 'classic' },
  { id: 'midnight', name: 'Midnight', description: 'Deep blue night', category: 'trending' },
  { id: 'peach', name: 'Peach', description: 'Warm peachy aesthetic', category: 'trending' },
  { id: 'emerald', name: 'Emerald', description: 'Lush green tones', category: 'trending' },
]
