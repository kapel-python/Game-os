import {
  MessageCircle, MessageSquare, Phone, Compass, Image, Images, StickyNote, Map, MapPin, Wallet, Mic, HeartPulse, Heart,
  Calendar, Settings, Calculator, Search, ChevronLeft, ChevronRight, ChevronDown, ChevronUp, Plus, X, Check, Wifi, WifiOff,
  Bluetooth, Plane, Moon, Sun, Flashlight, Camera, Battery, BatteryCharging, BatteryLow, Volume2, Lock, LockOpen, Trash2,
  Share, Star, Info, Play, Pause, SkipBack, SkipForward, RotateCcw, ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Send, Smile,
  Delete, Clock, Cloud, CloudSun, CloudRain, CloudSnow, CloudLightning, CloudFog, Footprints, BedDouble, Flame, Bell, BellOff,
  Signal, Navigation, Layers, Copy, Pencil, SquarePen, Folder, Globe, CreditCard, Repeat, Users, User, Video, Hash, Ellipsis,
  Eye, EyeOff, Download, Smartphone, Zap, Bookmark, LayoutGrid, Droplet, Droplets, Activity, Circle, Key, Mail, ShoppingBag,
  Coffee, Car, Utensils, Film, Music, Receipt, Crosshair, PhoneCall, PhoneOff, PhoneIncoming, PhoneOutgoing, PhoneMissed,
  Contact, CircleUser, Archive, TriangleAlert, RefreshCw, ZoomIn, Minus, Percent, Equal, Sunrise, Sunset, Tag, Fingerprint,
  Power, RotateCw, Tv, Wrench, Code, Link, Cast, Square, Lightbulb, Radio, Headphones, Gauge, Brush, Ghost, Keyboard, Divide,
  Share2, Thermometer, Wind, Home, Briefcase, Trees, Dumbbell, Mountain, House, Backpack, Pill, Trophy, Sparkles, Crown,
  ExternalLink, ShieldCheck, Infinity,
} from 'lucide';

const R = {
  MessageCircle, MessageSquare, Phone, Compass, Image, Images, StickyNote, Map, MapPin, Wallet, Mic, HeartPulse, Heart,
  Calendar, Settings, Calculator, Search, ChevronLeft, ChevronRight, ChevronDown, ChevronUp, Plus, X, Check, Wifi, WifiOff,
  Bluetooth, Plane, Moon, Sun, Flashlight, Camera, Battery, BatteryCharging, BatteryLow, Volume2, Lock, LockOpen, Trash2,
  Share, Star, Info, Play, Pause, SkipBack, SkipForward, RotateCcw, ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Send, Smile,
  Delete, Clock, Cloud, CloudSun, CloudRain, CloudSnow, CloudLightning, CloudFog, Footprints, BedDouble, Flame, Bell, BellOff,
  Signal, Navigation, Layers, Copy, Pencil, SquarePen, Folder, Globe, CreditCard, Repeat, Users, User, Video, Hash, Ellipsis,
  Eye, EyeOff, Download, Smartphone, Zap, Bookmark, LayoutGrid, Droplet, Droplets, Activity, Circle, Key, Mail, ShoppingBag,
  Coffee, Car, Utensils, Film, Music, Receipt, Crosshair, PhoneCall, PhoneOff, PhoneIncoming, PhoneOutgoing, PhoneMissed,
  Contact, CircleUser, Archive, TriangleAlert, RefreshCw, ZoomIn, Minus, Percent, Equal, Sunrise, Sunset, Tag, Fingerprint,
  Power, RotateCw, Tv, Wrench, Code, Link, Cast, Square, Lightbulb, Radio, Headphones, Gauge, Brush, Ghost, Keyboard, Divide,
  Share2, Thermometer, Wind, Home, Briefcase, Trees, Dumbbell, Mountain, House, Backpack, Pill, Trophy, Sparkles, Crown,
  ExternalLink, ShieldCheck, Infinity,
};

const cache = {};
/** SVG-строка иконки. icon('Heart', 20, 2, 'fill') */
export function icon(name, size = 20, sw = 2, cls = '') {
  const key = `${name}|${size}|${sw}|${cls}`;
  if (cache[key]) return cache[key];
  const node = R[name];
  if (!node) return '';
  const inner = node
    .map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).filter(([k]) => k !== 'key').map(([k, v]) => `${k}="${v}"`).join(' ')}/>`)
    .join('');
  return (cache[key] =
    `<svg class="ic ${cls}" xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`);
}
