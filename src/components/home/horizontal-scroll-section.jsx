"use client";

import { useRef, useState, useEffect } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

const HorizontalScrollSection = ({ title, children, viewAllLink, viewAllText, backgroundImage, backgroundColor }) => {
  const scrollRef = useRef(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [startX, setStartX] = useState(0);
  const [scrollLeftStart, setScrollLeftStart] = useState(0);

  const checkScrollButtons = () => {
    const track = scrollRef.current;
    if (!track) return;

    const { scrollLeft, scrollWidth, clientWidth } = track;
    const maxScroll = scrollWidth - clientWidth;
    const rtl = getComputedStyle(track).direction === "rtl";
    const offset = Math.max(0, Math.min(maxScroll, rtl ? -scrollLeft : scrollLeft));
    setCanScrollLeft(rtl ? offset < maxScroll - 1 : offset > 1);
    setCanScrollRight(rtl ? offset > 1 : offset < maxScroll - 1);
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      checkScrollButtons();
    }, 100);
    
    const scrollElement = scrollRef.current;
    if (scrollElement) {
      scrollElement.addEventListener("scroll", checkScrollButtons);
      window.addEventListener("resize", checkScrollButtons);
      return () => {
        clearTimeout(timer);
        scrollElement.removeEventListener("scroll", checkScrollButtons);
        window.removeEventListener("resize", checkScrollButtons);
      };
    }
    return () => clearTimeout(timer);
  }, []);

  const scroll = (direction) => {
    if (scrollRef.current) {
      const scrollAmount = 320;
      scrollRef.current.scrollBy({
        left: direction === "left" ? -scrollAmount : scrollAmount,
        behavior: "smooth",
      });
    }
  };

  const handleMouseDown = (e) => {
    setIsDragging(true);
    setStartX(e.pageX - scrollRef.current.offsetLeft);
    setScrollLeftStart(scrollRef.current.scrollLeft);
  };

  const handleMouseMove = (e) => {
    if (!isDragging) return;
    e.preventDefault();
    const x = e.pageX - scrollRef.current.offsetLeft;
    const walk = (x - startX) * 1.5;
    scrollRef.current.scrollLeft = scrollLeftStart - walk;
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleMouseLeave = () => {
    setIsDragging(false);
  };

  const arrowVisibility = canScrollLeft || canScrollRight ? "sm:flex" : "";
  const sectionStyle = backgroundImage ? {
    backgroundImage: `url(${backgroundImage})`,
    backgroundRepeat: 'repeat',
    backgroundSize: 'auto',
  } : {};

  const sectionClasses = `space-y-5 relative rounded-2xl ${backgroundColor ? backgroundColor : ''} ${backgroundImage ? 'p-3 sm:p-6' : ''}`;

  return (
    <section className={sectionClasses} style={sectionStyle}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <h2 className={`text-xl font-bold sm:text-2xl ${backgroundImage ? 'text-white' : ''}`}>{title}</h2>
        {viewAllLink && (
          <a
            href={viewAllLink}
            className={`text-sm flex items-center gap-1 ${backgroundImage ? 'text-white hover:text-gray-200' : 'text-green-600 hover:text-green-700'}`}
          >
            {viewAllText || "مشاهده همه"}
            <ChevronLeft className="w-4 h-4 shrink-0" />
          </a>
        )}
      </div>

      <div className="relative">
        <button
          type="button"
          onClick={() => scroll("right")}
          disabled={!canScrollRight}
          className={`absolute right-0 top-1/2 z-10 hidden size-11 -translate-y-1/2 items-center justify-center rounded-full border bg-card shadow-lg transition-all hover:bg-muted ${arrowVisibility} ${!canScrollRight ? 'opacity-40 cursor-not-allowed' : ''}`}
          aria-label="حرکت به راست"
        >
          <ChevronRight className="size-6 text-foreground" />
        </button>

        <div
          ref={scrollRef}
          className={`flex min-w-0 gap-3 overflow-x-auto overscroll-x-contain pb-4 sm:gap-4 sm:px-6 ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
          style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseLeave}
        >
          {children}
        </div>

        <button
          type="button"
          onClick={() => scroll("left")}
          disabled={!canScrollLeft}
          className={`absolute left-0 top-1/2 z-10 hidden size-11 -translate-y-1/2 items-center justify-center rounded-full border bg-card shadow-lg transition-all hover:bg-muted ${arrowVisibility} ${!canScrollLeft ? 'opacity-40 cursor-not-allowed' : ''}`}
          aria-label="حرکت به چپ"
        >
          <ChevronLeft className="size-6 text-foreground" />
        </button>
      </div>
    </section>
  );
};

export default HorizontalScrollSection;
