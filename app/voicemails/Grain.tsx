"use client";

import { useEffect, useRef } from "react";
import s from "./voicemails.module.css";

export default function Grain() {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const tile = document.createElement("canvas");
    tile.width = tile.height = 192;
    const pen = tile.getContext("2d")!;
    const image = pen.createImageData(192, 192);
    for (let i = 0; i < image.data.length; i += 4) {
      const v = Math.random() * 255;
      image.data.set([v, v * 0.97, v * 0.9, Math.random() * 150], i);
    }
    pen.putImageData(image, 0, 0);
    el.current!.style.backgroundImage = `url(${tile.toDataURL()})`;
  }, []);
  return <div ref={el} className={s.grain} aria-hidden="true" />;
}
