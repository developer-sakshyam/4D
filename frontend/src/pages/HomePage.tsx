import { useRef } from 'react'
import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { ArrowDownRight, ArrowRight, ExternalLink, Link2, UsersRound, MessageCircle } from 'lucide-react'
import { CyberButton } from '../components/CyberButton'
import { CyberGlobe3D } from '../components/CyberGlobe3D'
import { openDigitalSafetyAssistant } from '../lib/assistantEvents'
import './HomePage.css'

gsap.registerPlugin(useGSAP, ScrollTrigger)

const toolLinks = [
  ['01', 'Suspicious URL Analyzer', 'Check URL structure and visible warning signs.', '/resources#suspicious-url'],
  ['02', 'QR Code Analyzer', 'Decode a QR destination locally before opening it.', '/resources#qr-code'],
  ['03', 'Fake Payment Screenshot Analyzer', 'Review what a screenshot can and cannot establish.', '/resources#fake-payment'],
]

function HomeFooter() {
  return <footer className="site-footer"><a className="footer-brand" href="/">CYBERचिनो</a><span>CYBERSECURITY / DIGITAL SAFETY</span><a className="footer-top" href="#top">BACK TO TOP <ArrowRight size={14} aria-hidden="true" /></a></footer>
}

export function HomePage() {
  const pageRef = useRef<HTMLElement>(null)

  useGSAP((_, makeSafe) => {
    const media = gsap.matchMedia()
    const cleanups: Array<() => void> = []

    media.add(
      { reduceMotion: '(prefers-reduced-motion: reduce)', desktop: '(min-width: 701px)' },
      (context) => {
        const { reduceMotion, desktop } = context.conditions as { reduceMotion: boolean; desktop: boolean }
        if (reduceMotion) return

        // Crisp landing hero choreography matching the Resources page rhythm
        const entrance = gsap.timeline({ defaults: { ease: 'power3.out' } })
        entrance
          .from('.home-v2__hero-meta', { autoAlpha: 0, x: -12, duration: 0.35 })
          .from('[data-home-line]', { autoAlpha: 0, y: 20, duration: 0.62, stagger: 0.08 }, '-=0.12')
          .from('[data-home-intro], .home-v2__scope', { autoAlpha: 0, y: 10, duration: 0.38, stagger: 0.08 }, '-=0.25')
          .from('.home-v2__actions > *', { autoAlpha: 0, x: -10, duration: 0.36, stagger: 0.07 }, '-=0.18')
          .from('.home-network', { clipPath: 'inset(0 0 0 5%)', autoAlpha: 0, duration: 0.5 }, 0.14)
          .from('.cyber-globe-3d', { clipPath: 'inset(0 0 0 6%)', autoAlpha: 0, duration: 0.55, clearProps: 'clipPath' }, '-=0.3')
          .from('.home-v2__art-index, .home-v2__scroll', { autoAlpha: 0, y: 8, duration: 0.34, stagger: 0.06 }, '-=0.2')

        // Draw schematic network edges & reveal nodes crisply inside the same beat
        const edges = gsap.utils.toArray<SVGPathElement>('.home-network__edges path', pageRef.current)
        edges.forEach((edge) => {
          const length = edge.getTotalLength()
          gsap.set(edge, { strokeDasharray: `${length} ${length}`, strokeDashoffset: length })
        })
        if (edges.length) {
          gsap.to(edges, { strokeDashoffset: 0, duration: 0.9, stagger: 0.06, ease: 'power2.out', delay: 0.32 })
        }
        const schematicNodes = gsap.utils.toArray<SVGGElement>('.home-network__nodes .home-network__node', pageRef.current)
        if (schematicNodes.length) {
          gsap.from(schematicNodes, {
            autoAlpha: 0,
            scale: 0.85,
            transformOrigin: 'center center',
            duration: 0.36,
            stagger: 0.055,
            ease: 'back.out(1.4)',
            delay: 0.42,
          })
        }

        // Scroll cue gentle nudge indicating downward navigation
        const scrollArrow = pageRef.current?.querySelector<SVGElement>('.home-v2__scroll svg')
        if (scrollArrow) {
          gsap.to(scrollArrow, {
            x: 3,
            y: 3,
            duration: 1.5,
            repeat: -1,
            yoyo: true,
            ease: 'sine.inOut',
            delay: 1.2,
          })
        }

        // Subtle core ring pulse on the existing Scam DNA schematic diagram
        const coreRing = pageRef.current?.querySelector<SVGCircleElement>('.home-network__node--core .home-network__inner')
        if (coreRing) {
          gsap.to(coreRing, {
            scale: 1.07,
            opacity: 0.65,
            transformOrigin: 'center center',
            duration: 2.8,
            repeat: -1,
            yoyo: true,
            ease: 'sine.inOut',
            delay: 1.05,
          })
        }

        // Section chapter reveals (moved here from App.tsx so all home GSAP is unified)
        gsap.utils.toArray<HTMLElement>('[data-home-reveal]', pageRef.current).forEach((element) => {
          gsap.from(element, {
            autoAlpha: 0,
            y: 22,
            duration: 0.62,
            ease: 'power2.out',
            scrollTrigger: { trigger: element, start: 'top 84%', toggleActions: 'play none none none', once: true },
          })
        })

        // Side callout wipes on Intelligence and Community sections
        gsap.utils.toArray<HTMLElement>('.home-v2__intel-note, .home-v2__community-symbol', pageRef.current).forEach((el) => {
          gsap.from(el, {
            clipPath: 'inset(0 0 0 6%)',
            autoAlpha: 0,
            duration: 0.56,
            ease: 'power3.out',
            scrollTrigger: { trigger: el, start: 'top 82%', toggleActions: 'play none none none', once: true },
          })
        })

        // Section-index staggered entrance
        gsap.utils.toArray<HTMLElement>('.home-v2__section', pageRef.current).forEach((section) => {
          const indexItems = section.querySelectorAll<HTMLElement>('.home-v2__section-index span')
          const heading = section.querySelector<HTMLElement>('h2')
          const copyBlocks = section.querySelectorAll<HTMLElement>('.home-v2__body, .home-v2__tools-head > p, .home-v2__eyebrow')
          const tl = gsap.timeline({
            defaults: { ease: 'power3.out' },
            scrollTrigger: {
              trigger: section,
              start: 'top 80%',
              toggleActions: 'play none none none',
              once: true,
            },
          })

          if (indexItems.length) {
            tl.from(indexItems, { autoAlpha: 0, x: -10, duration: 0.35, stagger: 0.06 })
          }
          if (heading) {
            tl.from(heading, { autoAlpha: 0, y: 20, clipPath: 'inset(0 0 18% 0)', duration: 0.62, ease: 'power4.out' }, '-=0.18')
          }
          if (copyBlocks.length) {
            tl.from(copyBlocks, { autoAlpha: 0, y: 12, duration: 0.42, stagger: 0.07 }, '-=0.34')
          }
        })

        // Staggered security tool rows on scroll
        const toolRows = gsap.utils.toArray<HTMLElement>('.home-v2__tool-row', pageRef.current)
        if (toolRows.length) {
          gsap.from(toolRows, {
            autoAlpha: 0,
            x: -14,
            duration: 0.48,
            stagger: 0.09,
            ease: 'power3.out',
            clearProps: 'transform',
            scrollTrigger: {
              trigger: '.home-v2__tool-register',
              start: 'top 82%',
              toggleActions: 'play none none none',
              once: true,
            },
          })
        }

        // Final band choreography
        const finalBand = pageRef.current?.querySelector<HTMLElement>('.home-v2__final')
        if (finalBand) {
          const finalChildren = finalBand.querySelectorAll<HTMLElement>('.home-v2__eyebrow, h2, .home-v2__final-actions > *')
          gsap.from(finalChildren, {
            autoAlpha: 0,
            y: 16,
            duration: 0.5,
            stagger: 0.08,
            ease: 'power3.out',
            scrollTrigger: {
              trigger: finalBand,
              start: 'top 84%',
              toggleActions: 'play none none none',
              once: true,
            },
          })
        }

        // Subtle desktop parallax on photo, network card & vertical art index + pointer depth
        if (desktop) {
          gsap.to('.cyber-globe-3d', {
            yPercent: 4,
            ease: 'none',
            scrollTrigger: { trigger: '.home-v2__hero', start: 'top top', end: 'bottom top', scrub: 0.8 },
          })
          const artIndex = pageRef.current?.querySelector<HTMLElement>('.home-v2__art-index')
          if (artIndex) {
            gsap.to(artIndex, {
              y: -36,
              ease: 'none',
              scrollTrigger: {
                trigger: '.home-v2__hero',
                start: 'top top',
                end: 'bottom top',
                scrub: 0.7,
              },
            })
          }

          const networkArt = pageRef.current?.querySelector<HTMLElement>('.home-v2__hero-art')
          const networkSvg = pageRef.current?.querySelector<SVGSVGElement>('.home-network__svg')
          if (networkArt && networkSvg && makeSafe) {
            const xTo = gsap.quickTo(networkSvg, 'x', { duration: 0.65, ease: 'power3.out' })
            const yTo = gsap.quickTo(networkSvg, 'y', { duration: 0.65, ease: 'power3.out' })
            const onMove = makeSafe((event: Event) => {
              const pointer = event as PointerEvent
              if (pointer.pointerType === 'touch') return
              const rect = networkArt.getBoundingClientRect()
              if (!rect.width || !rect.height) return
              xTo(((pointer.clientX - rect.left) / rect.width - 0.5) * 10)
              yTo(((pointer.clientY - rect.top) / rect.height - 0.5) * 8)
            })
            const onLeave = makeSafe(() => {
              xTo(0)
              yTo(0)
            })
            networkArt.addEventListener('pointermove', onMove)
            networkArt.addEventListener('pointerleave', onLeave)
            cleanups.push(() => {
              networkArt.removeEventListener('pointermove', onMove)
              networkArt.removeEventListener('pointerleave', onLeave)
            })
          }

          // Subtle directional node inspection on the homepage schematic diagram
          const nodes = pageRef.current?.querySelectorAll<SVGGElement>('.home-network__node') ?? []
          nodes.forEach((node) => {
            if (!makeSafe) return
            const circle = node.querySelector<SVGCircleElement>('circle')
            if (!circle) return
            const enter = makeSafe(() => {
              gsap.to(circle, { scale: 1.12, transformOrigin: 'center center', duration: 0.22, ease: 'power2.out', overwrite: true })
            })
            const leave = makeSafe(() => {
              gsap.to(circle, { scale: 1, transformOrigin: 'center center', duration: 0.26, ease: 'power2.out', overwrite: true })
            })
            node.addEventListener('pointerenter', enter)
            node.addEventListener('pointerleave', leave)
            cleanups.push(() => {
              node.removeEventListener('pointerenter', enter)
              node.removeEventListener('pointerleave', leave)
            })
          })
        }
      },
    )

    return () => {
      cleanups.forEach((fn) => fn())
      media.revert()
    }
  }, { scope: pageRef })

  return <>
    <main id="main-content" className="home-v2" tabIndex={-1} ref={pageRef}>
      <section className="home-v2__hero" aria-labelledby="home-title">
        <div className="home-v2__hero-copy">
          <div className="home-v2__eyebrow home-v2__hero-meta"><span>CYBERचिनो</span><i /> <span>DIGITAL SAFETY</span></div>
          <h1 id="home-title" className="home-v2__headline"><span data-home-line>SEE THE PATTERN.</span><span data-home-line>STOP THE <em>SCAM.</em></span></h1>
          <p className="home-v2__intro" data-home-intro>Understand suspicious activity, uncover scam connections and make safer decisions in Nepal&apos;s digital world.</p>
          <div className="home-v2__actions" data-home-actions>
            <CyberButton className="home-v2__button home-v2__button--primary" href="/scam-dna">Explore Scam Intelligence <ArrowRight size={17} aria-hidden="true" /></CyberButton>
            <CyberButton className="home-v2__button home-v2__button--secondary" href="/resources">Analyze a Scam <ArrowDownRight size={17} aria-hidden="true" /></CyberButton>
          </div>
          <p className="home-v2__scope">Independent digital safety tools and community intelligence for people in Nepal.</p>
        </div>
        <div className="home-v2__hero-art" data-home-art>
          <CyberGlobe3D />
          <span className="home-v2__art-index" aria-hidden="true">CN—01</span>
        </div>
        <a className="home-v2__scroll" href="#home-problem"><span>SCROLL TO EXPLORE</span><ArrowDownRight size={15} aria-hidden="true" /></a>
      </section>

      <section id="home-problem" className="home-v2__section home-v2__problem" data-home-reveal>
        <div className="home-v2__section-index"><span>01</span><span>THE PROBLEM</span></div>
        <div className="home-v2__problem-layout"><h2>Scams borrow the<br /><em>trust we already have.</em></h2><div className="home-v2__body"><p>Digital fraud can arrive as a familiar payment request, an urgent message, a copied identity or a link that looks routine. The details change. Pressure and misplaced trust often remain.</p><p>For people navigating Nepal&apos;s growing digital services, a clear way to pause, check and report suspicious activity matters.</p></div></div>
      </section>

      <section id="home-intelligence" className="home-v2__section home-v2__intelligence" data-home-reveal>
        <div className="home-v2__section-index"><span>02</span><span>OUR INTELLIGENCE</span></div>
        <div className="home-v2__intel-layout"><div><p className="home-v2__eyebrow">FROM SIGNALS TO CONTEXT</p><h2>One report can<br />hold <em>many clues.</em></h2><p className="home-v2__body">Scam DNA organizes patterns such as impersonation and manipulation tactics. Relationship mapping can show where identifiers or behaviors overlap across reviewed incidents.</p><a className="home-v2__text-link" href="/scam-dna">Explore Scam DNA <ArrowRight size={16} /></a></div>
          <aside className="home-v2__intel-note"><span className="home-v2__note-mark"><Link2 size={20} /></span><p>Exact identifier matches and approximate pattern similarities are shown as different signals. Similarity does not establish that incidents share a perpetrator or organization.</p><a href="/scam-dna">See how intelligence is presented <ArrowRight size={15} /></a></aside></div>
      </section>

      <section id="home-tools" className="home-v2__section home-v2__tools" data-home-reveal>
        <div className="home-v2__section-index"><span>03</span><span>SECURITY TOOLS</span></div>
        <div className="home-v2__tools-head"><h2>Pause. Check.<br /><em>Then decide.</em></h2><p>Practical tools for reviewing suspicious digital content. Results should be treated as guidance, not proof of safety or fraud.</p></div>
        <div className="home-v2__tool-register" aria-label="Security tools">{toolLinks.map(([number, title, description, href]) => <a href={href} className="home-v2__tool-row" key={number}><span>{number}</span><strong>{title}</strong><small>{description}</small><ArrowRight size={17} aria-hidden="true" /></a>)}</div>
      </section>

      <section id="home-community" className="home-v2__section home-v2__community" data-home-reveal>
        <div className="home-v2__section-index"><span>04</span><span>COMMUNITY INTELLIGENCE</span></div>
        <div className="home-v2__community-layout"><div className="home-v2__community-symbol" aria-hidden="true"><UsersRound /><span>REPORT / REVIEW / INFORM</span></div><div><h2>Shared reports.<br /><em>Careful review.</em></h2><p className="home-v2__body">People can submit suspicious incidents to help build community awareness. A submission is not automatically verified or published as a warning. Only reviewed reports can contribute to public historical intelligence.</p><a className="home-v2__text-link" href="/community-reports">Visit Community Reports <ArrowRight size={16} /></a></div></div>
      </section>

      <section id="home-assistant" className="home-v2__section home-v2__assistant" data-home-reveal>
        <div className="home-v2__section-index"><span>05</span><span>AI DIGITAL SAFETY ASSISTANT</span></div>
        <div className="home-v2__assistant-layout"><div><p className="home-v2__eyebrow">GUIDANCE WHEN YOU NEED IT</p><h2>Make the next<br />step <em>clearer.</em></h2></div><div className="home-v2__assistant-copy"><p className="home-v2__body">Ask general cybersecurity questions and get Nepal-focused digital safety guidance, including how to find the official Cyber Bureau complaint instructions. The assistant does not submit complaints or guarantee recovery.</p><button type="button" className="home-v2__text-link home-v2__assistant-open" onClick={() => openDigitalSafetyAssistant('How can I stay safer online?')}>Ask the Safety Assistant <MessageCircle size={16} /></button></div></div>
      </section>

      <section className="home-v2__final" data-home-reveal><div><span className="home-v2__eyebrow">CYBERचिनो / DIGITAL SAFETY</span><h2>See more clearly.<br /><em>Choose your next step.</em></h2></div><div className="home-v2__final-actions"><CyberButton className="home-v2__button home-v2__button--primary" href="/scam-dna">Explore Scam Intelligence <ArrowRight size={17} /></CyberButton><a href="/community-reports">Browse community reports <ExternalLink size={15} /></a></div></section>
    </main>
    <HomeFooter />
  </>
}
