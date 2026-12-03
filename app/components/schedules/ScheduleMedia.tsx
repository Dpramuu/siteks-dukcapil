export default function ScheduleMedia({ src, alt, className, video }: {
  src: string; alt: string; className?: string; video?: boolean;
}) {
  if (video ?? /\.mp4(?:$|[?#])/i.test(src)) {
    return <video src={src} controls playsInline preload="metadata" aria-label={alt || 'Video jadwal'} className={className} />;
  }
  return <img src={src} alt={alt} className={className} />;
}
