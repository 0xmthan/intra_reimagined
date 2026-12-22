// What the Holy Graph's data doesn't say about a project (holy-graph.ts): solo or team, the language
// it's written in, and what it asks for in a sentence. Kept here rather than on our server:
// it hardly ever changes, and the card then has nothing to wait for.
// Each project: slug: [team, language, summary].
//  - team: '' = solo, 'T' = a team whose size we haven't checked, '2–3' = its size, '?' = we don't know.
//  - language: '' = we don't know (the card leaves it out), 'Any language' = your choice.

type Row = [team: string, language: string, about: string];

export interface ProjectInfo {
  /** "Solo", "Team", "Team · 2–3 people", or '' when we don't know. */
  team: string;
  /** For the graph itself, where there's little room: "Solo", "Team" or "2–3 people". */
  shortTeam: string;
  /** A team, but we don't know of how many. */
  sizeMissing?: true;
  language: string;
  about: string;
}

const CPP = 'C++98';
const ANY = 'Any language';
const KERNEL = 'Any language + Assembly';

const AGENT_SMITH: Row = ['2–3', 'Python', 'An AI agent that writes code, runs it in a sandbox and fixes its own mistakes.'];
const RAG: Row = ['', 'Python', 'A system that answers questions about a code repository by finding the relevant files and citing them.'];
const CALL_ME: Row = ['', 'Python', 'Turn a request in plain language into a valid JSON function call with a small LLM.'];
const B2B: Row = ['', 'Linux, Bash', 'Set up a secure Linux server in a virtual machine: partitions, sudo, SSH and a firewall.'];

const PROJECTS: Record<string, Row> = {
  // ---------- Common Core ----------
  '42cursus-libft': ['', 'C', 'Rewrite the basic functions of the C standard library and build your own library.'],
  '42cursus-ft_printf': ['', 'C', 'Rewrite printf from scratch and learn to work with a variable number of arguments.'],
  '42cursus-get_next_line': ['', 'C', 'Read a file so that each call returns one line.'],
  born2beroot: B2B,
  '42next-born2beroot': B2B,
  '42cursus-push_swap': ['', 'C', 'Sort numbers in as few moves as possible with two stacks and a limited set of instructions.'],
  '42next-push_swap': ['2', 'C', 'Sort numbers in as few moves as possible with two stacks and a limited set of instructions.'],
  'a-maze-ing': ['2', 'Python', 'Generate mazes that follow the given rules and display them.'],
  'python-module-00': ['', 'Python', 'Introduction to Python: variables, functions, loops.'],
  'python-module-01': ['', 'Python', 'Introduction to object-oriented programming with classes and objects.'],
  'python-module-02': ['', 'Python', 'Error handling: try/except and your own exception classes.'],
  'python-module-03': ['', 'Python', 'Process data with structures such as lists, dictionaries, sets and tuples.'],
  'python-module-04': ['', 'Python', 'Read and write files, and handle data streams safely.'],
  'python-module-05': ['', 'Python', 'Write data processing systems with abstract classes and polymorphism.'],
  'python-module-05-bis': ['', 'Python', 'Set up a properly packaged project with virtual environments, pip and Poetry.'],
  'python-module-06': ['', 'Python', 'The import system: packages, __init__.py and circular import problems.'],
  'python-module-06-bis': ['', 'Python', 'Abstract classes, Protocol and basic design patterns.'],
  'python-module-07': ['', 'Python', 'A modular card game system built with abstract classes and interfaces.'],
  'python-module-08': ['', 'Python', 'Virtual environments, package management and environment variables.'],
  'python-module-09': ['', 'Python', 'Write data models and validation rules with Pydantic.'],
  'python-module-10': ['', 'Python', 'Functional programming: lambdas, closures, functools and decorators.'],
  'call-me-maybe': CALL_ME,
  '42cursus-call-me-maybe': CALL_ME,
  codexion: ['', 'C', 'A simulation of coders sharing a limited resource, with threads and mutexes.'],
  'fly-in': ['', 'Python', 'Get a fleet of drones to its destination in as few turns as possible, within the capacity rules.'],
  netpractice: ['', 'No code', 'A 10-level networking puzzle: fix the IP, subnet and routing settings.'],
  'rag-against-the-machine': RAG,
  '42cursus-rag-against-the-machine': RAG,
  'pac-man': ['2', 'Python', 'A packaged Pac-Man game with a menu, levels and a high score table.'],
  inception: ['', 'Docker, Bash', 'Set up an infrastructure of NGINX, WordPress and MariaDB with Docker Compose.'],
  'the-answer-protocol': ['2–3', 'C, C++, Rust, Go or Zig', 'A multiplayer text adventure: a TCP server, with terminal and graphical clients.'],
  'agent-smith': AGENT_SMITH,
  '42cursus-agent-smith': AGENT_SMITH,
  tree_nity: ['2–3', 'C++ or Go', 'A Kafka-like message queue: topics, producers and consumers.'],
  ft_transcendence: ['4–5', ANY, 'A complete web application on a topic the team chooses, earning points through modules.'],
  '42_collaborative_resume': ['', 'No code', 'Interview each other with a friend and write résumés that show your strengths.'],
  pipex: ['', 'C', 'Recreate the shell’s pipes and redirections in your own program.'],
  minitalk: ['', 'C', 'Send messages between two programs using only UNIX signals.'],
  so_long: ['', 'C', 'A small 2D game with MiniLibX: collect the items and reach the exit.'],
  '42cursus-fdf': ['', 'C', 'Draw a height map as a 3D wireframe.'],
  '42cursus-fract-ol': ['', 'C', 'Draw the Mandelbrot and Julia fractals and zoom into them.'],
  '42cursus-philosophers': ['', 'C', 'Dining philosophers: let no one starve, with threads and mutexes.'],
  '42cursus-minishell': ['2', 'C', 'Write a small Bash-like shell: commands, pipes, redirections, signals.'],
  cub3d: ['2', 'C', 'Draw a maze view in the style of Wolfenstein 3D with raycasting.'],
  minirt: ['2', 'C', 'Draw 3D scenes of spheres, planes and cylinders with ray tracing.'],
  webserv: ['2–3', CPP, 'Write your own HTTP server that works with a browser.'],
  ft_irc: ['2–3', CPP, 'Write a chat server that works with a real IRC client.'],
  'cpp-module-00': ['', CPP, 'Introduction to C++: classes, member functions, streams.'],
  'cpp-module-01': ['', CPP, 'Memory allocation, references and pointers to members.'],
  'cpp-module-02': ['', CPP, 'Operator overloading and Orthodox Canonical classes.'],
  'cpp-module-03': ['', CPP, 'Inheritance between classes.'],
  'cpp-module-04': ['', CPP, 'Polymorphism, abstract classes and interfaces.'],
  'cpp-module-05': ['', CPP, 'try/catch and exceptions.'],
  'cpp-module-06': ['', CPP, 'C++ type conversions (casts).'],
  'cpp-module-07': ['', CPP, 'Templates.'],
  'cpp-module-08': ['', CPP, 'Templated containers, iterators and algorithms.'],
  'cpp-module-09': ['', CPP, 'Solve small problems with STL containers.'],
  '42next-exam-rank-02': ['', '', 'An exam taken at school, alone and without internet.'],
  '42next-exam-rank-03': ['', '', 'An exam taken at school, alone and without internet.'],
  '42next-exam-rank-04': ['', '', 'An exam taken at school, alone and without internet.'],
  '42next-exam-rank-05': ['', '', 'An exam taken at school, alone and without internet.'],
  '42next-exam-rank-06': ['', '', 'An exam taken at school, alone and without internet.'],
  'exam-rank-02': ['', '', 'An exam taken at school, alone and without internet.'],
  'exam-rank-03': ['', '', 'An exam taken at school, alone and without internet.'],
  'exam-rank-04': ['', '', 'An exam taken at school, alone and without internet.'],
  'exam-rank-05': ['', '', 'An exam taken at school, alone and without internet.'],
  'exam-rank-06': ['', '', 'An exam taken at school, alone and without internet.'],

  // ---------- Unix ----------
  '42cursus-42sh': ['T', 'C', 'Minishell’s big brother: a complete shell, written as a team.'],
  '42cursus-ft_ls': ['', 'C', 'Rewrite the ls command.'],
  '42cursus-ft_select': ['', 'C', 'A terminal interface for selecting items, with termcaps.'],
  '42cursus-ft_script': ['', 'C', 'Rewrite the script command: record a terminal session.'],
  '42cursus-malloc': ['', 'C', 'Write your own malloc, free and realloc.'],
  nm: ['', 'C', 'Rewrite the nm command: list the symbols of an executable.'],
  '42cursus-strace': ['', 'C', 'Rewrite strace: show a program’s system calls.'],
  '42cursus-dr-quine': ['', 'C and Assembly', 'Write programs that output their own source code.'],
  '42cursus-lem-ipc': ['', 'C', 'A game between processes, with shared memory, semaphores and message queues.'],
  '42cursus-taskmaster': ['T', ANY, 'A supervisor-like program that starts and monitors processes.'],
  '42cursus-matt-daemon': ['T', 'C++', 'A daemon that listens on a port and logs what it receives.'],
  '42cursus-corewar': ['T', 'C', 'A virtual arena where programs fight: write the virtual machine and the assembler.'],
  '42cursus-zappy': ['T', '', 'A multiplayer network game: a server, a graphical client and an AI player.'],
  libasm: ['', 'Assembly', 'Write a few C library functions in 64-bit assembly.'],
  b: ['', '', 'Write a compiler for B, the ancestor of C.'],
  cc1: ['T', '', 'Write your own C compiler.'],
  ft_lex: ['', '', 'Rewrite lex: generate a lexical analyzer from regular expressions.'],
  ft_yacc: ['', '', 'Rewrite yacc: generate a parser from a grammar.'],
  ft_kleene: ['', '', 'Put language theory into practice through automata and formal languages.'],

  // ---------- Kernel ----------
  '42cursus-ft_linux': ['', 'Linux, Bash', 'Compile and install your own Linux distribution from scratch.'],
  '42cursus-little-penguin-1': ['', 'C', 'Small module and patch tasks for the Linux kernel.'],
  '42cursus-process-and-memory': ['', 'C', 'Add your own system call to the Linux kernel that gives information about a process.'],
  '42cursus-drivers-and-interrupts': ['', 'C', 'Write a keyboard driver for the Linux kernel.'],
  '42cursus-filesystem': ['T', 'C', 'Write your own file system for the Linux kernel.'],
  '42cursus-userspace_digressions': ['T', '', 'Write the first program that runs on Linux (init) yourself.'],
  '42cursus-kfs-1': ['T', KERNEL, 'Kernel from scratch 1: a kernel that boots with GRUB and prints to the screen.'],
  '42cursus-kfs-2': ['T', KERNEL, 'Kernel from scratch 2: set up the GDT and the kernel stack.'],
  '42cursus-kfs-3': ['T', KERNEL, 'Kernel from scratch 3: memory management and paging.'],
  '42cursus-kfs-4': ['T', KERNEL, 'Kernel from scratch 4: interrupts and the Interrupt Descriptor Table.'],
  '42cursus-kfs-5': ['T', KERNEL, 'Kernel from scratch 5: process management.'],
  '42cursus-kfs-6': ['T', KERNEL, 'Kernel from scratch 6: the file system.'],
  '42cursus-kfs-7': ['T', KERNEL, 'Kernel from scratch 7: system calls, users and sockets.'],
  '42cursus-kfs-8': ['T', KERNEL, 'Kernel from scratch 8: kernel modules.'],
  '42cursus-kfs-9': ['T', KERNEL, 'Kernel from scratch 9: read and execute ELF files.'],
  '42cursus-kfs-x': ['T', KERNEL, 'The finale of the kernel series: bring everything together into a complete environment.'],

  // ---------- Security ----------
  '42cursus-snow-crash': ['T', 'No code', 'Progress level by level by finding security flaws in a virtual machine.'],
  '42cursus-darkly': ['T', 'No code', 'Find the security flaws in a deliberately vulnerable website.'],
  '42cursus-rainfall': ['T', 'No code', 'The sequel to Snow Crash: exploit memory flaws in programs.'],
  '42cursus-override': ['T', 'No code', 'A harder Rainfall: exploit flaws in programs with protections enabled.'],
  '42cursus-boot2root': ['T', 'No code', 'Become root on a vulnerable server in at least two different ways.'],
  unleashthebox: ['', 'No code', 'Learn penetration testing by solving security lab machines.'],
  ft_malcolm: ['', 'C', 'Show how a man-in-the-middle attack works on a local network, using ARP.'],
  '42cursus-ft_ssl_md5': ['', 'C', 'Rewrite the hashing parts of OpenSSL, such as MD5 and SHA-256.'],
  '42cursus-ft_ssl_des': ['', 'C', 'Rewrite the Base64 and DES encryption parts of OpenSSL.'],
  '42cursus-ft_ssl_rsa': ['', 'C', 'Generate prime numbers and create RSA keys.'],
  '42cursus-woody-woodpacker': ['T', 'C and Assembly', 'A packer that encrypts an ELF program, which then decrypts itself when run.'],
  '42cursus-famine': ['T', 'C or Assembly', 'Study in a lab how a simple virus that adds a signature to files works.'],
  '42cursus-pestilence': ['T', '', 'The sequel to Famine: ways for code to hide itself.'],
  '42cursus-war': ['T', '', 'The sequel to Pestilence: a signature that changes on every run.'],
  '42cursus-death': ['T', '', 'The finale of the series: a program that changes its own code (metamorphic).'],
  '42cursus-ft_shield': ['T', '', 'Learn in a lab how a simple trojan that runs in the background is built.'],
  'tinky-winkey': ['T', 'C or C++', 'A Windows project that teaches Windows services and keyboard events.'],

  // ---------- Network, DevOps ----------
  '42cursus-ft_ping': ['', 'C', 'Rewrite the ping command.'],
  '42cursus-ft_traceroute': ['', 'C', 'Rewrite traceroute: show the path a packet takes.'],
  '42cursus-ft_nmap': ['T', 'C', 'Rewrite nmap’s port scanning with threads.'],
  'bgp-at-doors-of-autonomous-systems-is-simple': ['T', 'GNS3, Docker', 'Build networks with VXLAN and BGP-EVPN in GNS3.'],
  'inception-of-things': ['T', 'Kubernetes, Bash', 'Set up small Kubernetes clusters with K3s, K3d and Argo CD.'],
  'inception-of-wisdom': ['T', '', 'A system that notices a crashed service and repairs itself with a local LLM.'],
  'inception-of-context': ['T', '', 'Set up an AI coding assistant that runs on your own computer.'],
  '42cursus-cloud-1': ['T', 'Automation tools', 'Deploy a website to a cloud server with an automated setup.'],
  ft_lgtm: ['T', '', 'Deploy an application that runs WASM code on Kubernetes, with monitoring.'],
  ecomesh: ['T', '', 'Design a battery-powered sensor network that runs in the wild for a year without maintenance.'],
  datomic: ['', 'SQL and others', 'Solve twenty-level challenges in six different databases.'],

  // ---------- Algorithms, AI, math ----------
  '42cursus-lem_in': ['T', 'C', 'Get an ant colony through the rooms to its goal in as few steps as possible.'],
  '42cursus-n-puzzle': ['T', ANY, 'Solve the sliding number puzzle with the A* algorithm.'],
  '42cursus-rubik': ['T', ANY, 'A program that solves a Rubik’s cube in few moves.'],
  '42cursus-gomoku': ['T', ANY, 'An AI that beats humans at five in a row.'],
  '42cursus-expert-system': ['T', ANY, 'A program that draws conclusions from given logic rules.'],
  '42cursus-krpsim': ['T', ANY, 'Put a chain of processes in the most efficient order with limited resources.'],
  '42cursus-computorv1': ['', ANY, 'A program that solves equations up to the second degree.'],
  '42cursus-computorv2': ['', ANY, 'A calculator that supports matrices, complex numbers and functions.'],
  'ready-set-boole': ['', '', 'Exercises in Boolean algebra and set theory.'],
  matrix: ['', '', 'Learn linear algebra by writing vector and matrix operations yourself.'],
  ft_kalman: ['T', ANY, 'Find a vehicle’s position from noisy sensor data with a Kalman filter.'],
  '42cursus-ft_linear_regression': ['', ANY, 'Your first machine learning project: predict a car’s price from its mileage.'],
  '42cursus-dslr': ['T', '', 'Build Hogwarts’ Sorting Hat with logistic regression.'],
  '42cursus-multilayer-perceptron': ['', '', 'Write a multilayer neural network from scratch.'],
  '42cursus-total-perspective-vortex': ['', 'Python', 'Predict movement from brainwave (EEG) data.'],
  leaffliction: ['T', '', 'A computer vision project that recognizes plant diseases from photos of leaves.'],
  learn2slither: ['', '', 'An AI that teaches itself to play Snake with Q-learning.'],
  ftl_quantum: ['', '', 'Write programs that run on a real quantum computer.'],
  supercharge: ['', '', 'Place charging stations on a map and compare the classical and quantum methods.'],
  'python-for-data-science': ['', 'Python', 'A Python piscine for data science.'],
  'piscine-data-science': ['', '', 'A piscine introducing data engineering, analysis and modeling.'],
  'piscine-deep-learning': ['', '', 'A deep learning piscine: learn neural networks step by step.'],

  // ---------- Functional ----------
  '42cursus-piscine-ocaml': ['', 'OCaml', 'A functional programming piscine with OCaml.'],
  '42cursus-ft_turing': ['T', 'OCaml', 'Write a Turing machine simulator in a functional language.'],
  '42cursus-ft_ality': ['T', 'OCaml', 'A program that recognizes fighting game combos with a finite automaton.'],
  '42cursus-h42n42': ['', 'OCaml', 'A live simulation that runs in the browser, with Ocsigen.'],

  // ---------- C++, Java, objects ----------
  'piscine-object': ['', '', 'A piscine on object-oriented design and design patterns.'],
  libftpp: ['', 'C++', 'Write your own library of advanced C++ tools.'],
  abstract_data: ['', 'C++', 'Rewrite the C++ containers (vector, map…) from scratch.'],
  '42cursus-abstract-vm': ['', 'C++', 'A stack-based virtual machine that runs a simple assembly language.'],
  '42cursus-nibbler': ['T', 'C++', 'A Snake game whose graphics library can be swapped while it runs.'],
  '42cursus-bomberman': ['T', 'C++', 'A complete 3D Bomberman game, made as a team.'],
  '42cursus-avaj-launcher': ['', 'Java', 'Write a small aircraft simulation that follows a UML diagram.'],
  '42cursus-swingy': ['', 'Java', 'A small RPG with a Swing interface.'],
  '42cursus-fix-me': ['', 'Java', 'A stock exchange simulation that trades over the network.'],

  // ---------- Web, web3 ----------
  '42cursus-camagru': ['', '', 'A small Instagram-like site for making photo montages.'],
  '42cursus-matcha': ['T', ANY, 'Build a dating site with a micro-framework.'],
  '42cursus-hypertube': ['T', ANY, 'A web application to search for movies and watch them in the browser.'],
  '42cursus-red-tetris': ['T', 'JavaScript', 'Multiplayer Tetris over the network.'],
  'piscine-django': ['', 'Python', 'A web development piscine with Django.'],
  'piscine-ror': ['', 'Ruby', 'A web development piscine with Ruby on Rails.'],
  'piscine-symfony': ['', 'PHP', 'A web development piscine with Symfony.'],
  tokenizer: ['', '', 'Create your own token on the blockchain.'],
  tokenizeart: ['', '', 'Create your own NFT on the blockchain.'],
  tokenzwap: ['', '', 'Build an automated market maker (AMM) for swapping tokens.'],

  // ---------- Mobile ----------
  mobile: ['', '', 'A mobile app development piscine.'],
  '42cursus-ft_hangouts': ['', '', 'A contact management and messaging app for Android.'],
  '42cursus-swifty-companion': ['', '', 'A mobile app that shows student profiles with the 42 API.'],
  '42cursus-swifty-proteins': ['T', '', 'A mobile app that shows protein molecules in 3D.'],
  '42cursus-music-room': ['T', '', 'A mobile app, and its server, for making playlists together.'],
  peace_break: ['T', '', 'A mobile game in the style of a brick breaker.'],

  // ---------- Graphics, games ----------
  '42cursus-scop': ['', '', 'A small viewer that shows 3D models using the GPU.'],
  '42cursus-42run': ['', '', 'A Temple Run-style running game with OpenGL.'],
  '42cursus-humangl': ['T', '', 'A human model animated with matrices in OpenGL.'],
  '42cursus-particle-system': ['', '', 'Run millions of particles smoothly on the GPU.'],
  '42cursus-shaderpixel': ['T', '', 'Make visual effects such as fractals and clouds with shaders.'],
  '42cursus-ft_vox': ['T', '', 'A randomly generated, Minecraft-like voxel world.'],
  ft_minecraft: ['T', '', 'The sequel to ft_vox: advanced world generation, visuals and networking.'],
  '42cursus-mod1': ['T', '', 'A simulation of water flowing over 3D terrain.'],
  '42cursus-rt': ['T', 'C', 'miniRT’s big brother: ray tracing with mirrors, transparency and textures.'],
  '42cursus-doom-nukem': ['T', 'C', 'cub3D’s big brother: a game in the style of Doom and Duke Nukem.'],
  '42cursus-guimp': ['T', 'C', 'Write your own interface library, and a drawing program with it.'],
  '42cursus-in-the-shadows': ['', '', 'A puzzle game where you rotate objects to form shapes with their shadows.'],
  '42cursus-xv': ['T', 'Unity', 'A graphical interface for industrial processes, made with Unity.'],
  'freddie-mercury': ['T', '', 'An escape game in virtual reality.'],
  unity: ['', 'C#', 'A game development piscine with Unity.'],
  ft_newton: ['T', '', 'A physics engine that computes gravity and collisions.'],
  very_real_engine: ['T', '', 'Write your own game engine, with graphics and physics engines.'],
  retroemu: ['T', '', 'Write a Game Boy and Game Boy Color emulator.'],

  // ---------- Piscines, rushes, work ----------
  cybersecurity: ['', '', 'An introductory cybersecurity piscine.'],
  '42cursus-rushes': ['?', '', 'Quick 48-hour projects that open from time to time.'],
  'ai-rushes': ['', '', 'Short projects about artificial intelligence.'],
  'open-project': ['T', ANY, 'A big project of up to 6 months, on a topic the team chooses.'],
  'work-experience-i': ['', 'Work experience', 'Your first work experience at a company (internship or job).'],
  'work-experience-ii': ['', 'Work experience', 'Your second work experience at a company.'],
  'part_time-i': ['', 'Work experience', 'Your first part-time work experience.'],
  'part_time-ii': ['', 'Work experience', 'Your second part-time work experience.'],
  'startup-experience': ['', 'Work experience', 'Start your own company and work on it full time.'],
};

/** `known`: the team's size as intra gives it (team-size.ts), for those we only know to be a team. */
export function projectInfo(slug: string, known?: string): ProjectInfo | undefined {
  if (!Object.hasOwn(PROJECTS, slug)) return undefined;
  const [listed, language, about] = PROJECTS[slug];
  const size = listed === 'T' && known ? known : listed;
  if (size === '?') return { team: '', shortTeam: '', language, about };
  if (!size) return { team: 'Solo', shortTeam: 'Solo', language, about };
  if (size === 'T') return { team: 'Team', shortTeam: 'Team', sizeMissing: true, language, about };
  return { team: `Team · ${size} people`, shortTeam: `${size} people`, language, about };
}
