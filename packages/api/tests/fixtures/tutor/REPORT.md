# Tutor eval

Run 2026-12-01T10:31:40.517Z · 20 questions · Claude Haiku 5.5 · real tutor code, test database.

## Scores by setting

| Setting | Checks passed | Correctness | Clarity | Structure | Notes use | Length fit | Avg words | Cost / answer | Latency |
|---|---|---|---|---|---|---|---|---|---|
| v1 | 4/20 | 4.85 | 4.60 | 3.85 | 4.35 | 3.90 | 206 | $0.00060 | 4.1 s |
| v2-low | 19/20 | 4.80 | 4.80 | 4.70 | 4.55 | 4.45 | 177 | $0.00070 | 4.8 s |
| v2-medium | 20/20 | 4.95 | 4.95 | 4.70 | 4.55 | 4.65 | 182 | $0.00113 | 8.6 s |

Checks are code (answer first, length band ±20%, structure for the kind of question, KaTeX and Mermaid, given sources only, "Not in your notes", Hinglish, required facts). Grades are a separate Claude call on a fixed rubric, 1–5: a guide, not the final word.

## What failed a check

- **v1 · 02-os-process**: process without numbered steps
- **v1 · 03-os-compare**: comparison without a table
- **v1 · 04-os-in-notes**: opens with a heading, not the answer
- **v1 · 05-os-exam5**: opens with a heading, not the answer
- **v1 · 06-os-numerical**: numerical without a bold final answer
- **v1 · 07-dsa-process-code**: process without numbered steps
- **v1 · 08-dsa-concept**: opens with a heading, not the answer
- **v1 · 09-dsa-in-notes**: opens with a heading, not the answer
- **v1 · 10-dsa-exam10**: opens with a heading, not the answer; 196 words, band 450–600
- **v1 · 11-cn-compare**: opens with a heading, not the answer; comparison without a table
- **v1 · 12-cn-process**: opens with a heading, not the answer; process without numbered steps
- **v1 · 13-cn-not-in-notes**: opens with a heading, not the answer
- **v1 · 15-dl-numerical**: opens with a heading, not the answer; numerical without a bold final answer
- **v1 · 16-dl-hinglish**: opens with a heading, not the answer
- **v1 · 17-fin-numerical**: opens with a heading, not the answer; numerical without a bold final answer
- **v1 · 19-ent-hinglish**: opens with a heading, not the answer; comparison without a table
- **v2-low · 10-dsa-exam10**: 351 words, band 450–600

## Correctness by kind of question (grader, 1–5)

| Kind | v1 | v2-low | v2-medium |
|---|---|---|---|
| concept | 4.8 | 4.8 | 4.8 |
| process | 5.0 | 4.7 | 5.0 |
| comparison | 4.7 | 4.7 | 5.0 |
| in_notes | 5.0 | 5.0 | 5.0 |
| exam 5 | 4.0 | 5.0 | 5.0 |
| numerical | 5.0 | 5.0 | 5.0 |
| exam 10 | 5.0 | 4.0 | 5.0 |
| not_in_notes | 5.0 | 5.0 | 5.0 |

## Side by side (blind)

Each question's answers are in a shuffled order, labelled A, B, C…; which is which is in the key at the end. Judge before looking.

### 01-os-concept

> What is a deadlock?

#### A

A **deadlock** is when a set of processes are all blocked, each waiting for a resource held by another process in the set. [S1 b2] Nothing in that set can move forward, because each one is waiting on another member of the same set.

Intuition: picture a narrow bridge with a car on each end, both heading toward the other side. Each car needs the space the other one is occupying, so neither can move until one backs up. Deadlock is that standstill, but between processes competing for resources like locks, files or printers.

Your note gives four **necessary conditions** (Coffman), and all four must hold at once: [S1 b4, b5]

- **Mutual exclusion**: a resource is held by one process at a time.
- **Hold and wait**: a process holds one resource while waiting for another.
- **No preemption**: a resource can't be taken away, only released.
- **Circular wait**: P1 waits for P2, P2 for P3 … Pn for P1.

Prof. Iyer's mnemonic is "My Hostel Never Closes" for these four. [S1 b5]

The note lists three ways of handling deadlocks: [S1 b7]

- **Prevention**: break one of the four conditions (e.g. order resources to stop circular wait).
- **Avoidance**: the Banker's algorithm checks, before granting a request, that the new state is safe.
- **Detection and recovery**: build a wait-for graph, look for a cycle, then kill a process or preempt.

A common misconception is that deadlock and starvation are the same. In deadlock, every process in the set is stuck forever. In starvation, a process is only repeatedly passed over while others keep running. Also, removing any one of the four conditions is enough to prevent deadlock, which is why prevention works by breaking one of them.

#### B

A **deadlock** is when a set of processes are all blocked, each waiting for a resource held by another process in the same set [S1]. None of them can move on, so none of them finishes unless something outside the set intervenes.

Think of two students, each holding one pen and waiting for the other's ruler. Neither will give up what they hold, so both wait forever.

In an OS, the same thing might look like this:

- P1 holds the printer and waits for the scanner.
- P2 holds the scanner and waits for the printer.

Neither can proceed. P1 waits for P2 and P2 waits for P1, which forms a loop. That loop is the **circular wait** condition [S1].

Deadlock needs all four Coffman conditions at once: **mutual exclusion**, **hold and wait**, **no preemption** and **circular wait** [S1]. Prof. Iyer's mnemonic for them is "My Hostel Never Closes" [S1].

A common mistake is to call any waiting a deadlock. A process that is only slow, or is waiting for the CPU, is not deadlocked. Deadlock means the waiting forms a cycle that can never be broken.

#### C

A **deadlock** is a situation where a set of processes are all blocked, each waiting for a resource that another process in the same set holds, so none of them can ever proceed [S1]. Nothing outside the set has to act for them to be stuck: the wait is circular and self-sustaining.

### Why it happens

A deadlock needs four conditions to hold at the same time, known as the **Coffman conditions** [S1]:

- **Mutual exclusion**: a resource is held by one process at a time.
- **Hold and wait**: a process holds one resource while waiting for another.
- **No preemption**: a resource can't be taken away, only released by its holder.
- **Circular wait**: P1 waits for P2, P2 for P3, and so on until Pn waits for P1.

Your note's mnemonic for these is "My Hostel Never Closes" [S1]. All four must hold at once, so breaking any one of them prevents deadlock.

### A simple example

Suppose P1 holds printer A and wants scanner B, while P2 holds scanner B and wants printer A. Neither can move forward, and the cycle of waiting is the deadlock.

### Common mistake

A deadlock is not the same as starvation. In deadlock the processes are stuck forever; in starvation some process is just repeatedly passed over.

### 02-os-process

> How does the Banker's algorithm decide whether a state is safe?

#### A

The Banker's algorithm calls a state **safe** if it can find at least one order (a **safe sequence**) in which every process can get the resources it still needs, finish, and return what it holds. Your note defines it this way: $Need = Max - Allocation$, and the check starts with Available as the working pool [S1].

The test itself runs as a loop over the processes:

1. Set Work = Available and Finish[i] = false for every process [S1].
2. Find a process i with Finish[i] = false and $Need_i \le Work$. If none exists, stop.
3. Pretend process i runs to completion and releases its Allocation: Work = Work + Allocation[i], then Finish[i] = true. Add i to the safe sequence.
4. Repeat from step 2. If every Finish[i] is true, the state is safe. Otherwise it is unsafe.

Not in your notes. From general knowledge: the loop above is the standard form of this check, and the note only gives its idea.

**Worked example (one resource type):** Available = 3, and the processes are P1 (Allocation 2, Need 1), P2 (Allocation 1, Need 2), P3 (Allocation 0, Need 4).

- P2 can run, since its Need 2 is at most Work 3. It releases 1, so Work = 4.
- P1 can run, since its Need 1 is at most 4. It releases 2, so Work = 6.
- P3 can run, since its Need 4 is at most 6.

**Answer: The state is safe, with safe sequence <P2, P1, P3>.**

Avoidance uses this check before granting a request: the request is granted only if the state after granting it is still safe [S1].

#### B

Intuition: the banker only lends if, even in the worst case, every customer can still be paid off in some order. A state is safe if you can find at least one order to finish all processes without getting stuck.

### Banker's algorithm

Start by computing **Need = Max − Allocation** for each process. Set **Work** to Available and mark every **Finish[i]** as false. Then repeatedly look for a process i that is not finished and whose Need can be met from Work. If you find one, pretend it runs to completion and gives back its Allocation, so Work = Work + Allocation, and set Finish[i] true. Keep going. The state is **safe** if you can finish every process this way; the order you chose is the safe sequence. [S1]

A common misconception: a safe state does not mean no deadlock will ever happen in the future. It only means that, from this state, there exists at least one order in which everyone can finish. The algorithm also needs each process to declare its maximum demand up front, and it is used to decide whether to grant a request: grant only if the resulting state is still safe. Unsafe does not mean deadlocked; it means the system could reach deadlock if processes request in the worst way, so the request is refused for now.

Why it matters: this is deadlock avoidance, the middle option between prevention (breaking one of the four Coffman conditions) and detection with recovery. It lets the system keep resources flowing while never entering an unsafe state.

#### C

The Banker's algorithm declares a state **safe** if it can find at least one **safe sequence**: an order in which every process can obtain its remaining need, run to completion, and release everything it holds. If no such order exists, the state is unsafe and the request is refused. [S1]

Your note defines the pieces you need: **Need** is Max minus Allocation, and the check starts with Work equal to Available and every Finish[i] set to false. [S1]

### How the safety check works

1. Set Work = Available and Finish[i] = false for all processes. [S1]
2. Find a process i where Finish[i] is false and Need[i] ≤ Work.
3. If you find one, set Work = Work + Allocation[i] and Finish[i] = true, then go back to step 2.
4. If every Finish[i] becomes true, the state is safe and the order you picked is the safe sequence.
5. If no unfinished process can fit, the state is unsafe.

### Worked idea

Suppose Available = 3 and two processes need 2 and 4 more units. P1 (Need 2) fits, so it runs and returns its allocation, raising Work. Then P2 may fit. If both finish, the order P1, P2 is a safe sequence, so the state is safe.

**Answer: A state is safe when a complete safe sequence exists, found by repeatedly letting any process whose Need fits in Work finish and release its Allocation.**

Not in your notes. From general knowledge: the algorithm is run on a hypothetical grant before the real one, and the request is granted only if the resulting state is safe.

### 03-os-compare

> Compare paging and segmentation.

#### A

Paging and segmentation are both ways of mapping a process's logical addresses to physical memory, but paging splits memory into fixed-size blocks while segmentation splits it into variable-size logical units. Neither topic is covered in your notes, so the comparison below comes from general knowledge.

Not in your notes. From general knowledge:

| Aspect | Paging | Segmentation |
|---|---|---|
| Unit of division | Fixed-size pages (program) and frames (physical memory) | Variable-size segments, such as code, stack, data |
| Size | Same for every block | Differs per segment |
| Visible to programmer | No, the split is by the OS | Yes, segments follow the program's logical structure |
| Fragmentation | Internal fragmentation (last page partly used) | External fragmentation (gaps between segments) |
| Address form | Page number and offset | Segment number and offset |
| Mapping table | Page table | Segment table (base and limit) |

Use paging when you want simple allocation with no external fragmentation. Use segmentation when you want memory to match the program's logical parts, such as protecting code separately from data.

#### B

Your notes are about deadlocks and CPU scheduling, so they don't cover paging or segmentation. Here is an answer from general OS knowledge.

Intuition: both are ways to give each process its own memory space and to split memory into pieces. Paging cuts memory into equal-sized blocks. Segmentation cuts it into pieces that match the program's logical parts.

The comparison:

- **Paging**: fixed-size pages (for example 4 KB) of the logical address space are mapped to fixed-size frames of physical memory through a page table. Any page can go in any free frame, so there is no external fragmentation, but a last partly used page wastes some space inside it (internal fragmentation).
- **Segmentation**: variable-length segments (code, stack, heap, a particular array) are mapped through a segment table, where each entry holds a base and a limit. Segments follow the program's logical structure and support sharing and protection per segment, but because lengths vary, free memory breaks into gaps (external fragmentation).
- **Address form**: paging uses a page number and an offset. Segmentation uses a segment number and an offset.
- **Visibility**: paging is usually invisible to the programmer. Segmentation is visible, since the programmer sees the logical units.

A common misconception is that paging and segmentation are rival methods. Many systems combine them, with segments divided into pages.

Why it matters: paging is the simpler approach to physical memory and is used widely in modern systems. Segmentation is valued for matching the program's structure and for protection and sharing. Being able to say which kind of fragmentation each one causes is the core of the comparison.

#### C

Not in your notes. From general knowledge: **paging** divides memory into fixed-size blocks called pages, while **segmentation** divides a program into variable-size logical units called segments, such as code, stack and heap.

| Aspect | Paging | Segmentation |
|---|---|---|
| Unit size | Fixed (for example 4 KB) | Variable, set by the program's logical parts |
| Address form | Page number and offset | Segment number and offset |
| Mapping table | Page table, one base per page | Segment table, base and limit per segment |
| Fragmentation | Internal (last page partly empty) | External (gaps between segments) |
| Programmer's view | Hidden from the programmer | Visible; matches how the program is structured |
| Protection and sharing | Per page, less natural fit | Per segment, easy to share a code segment |

Use paging when simple, uniform memory management matters most, and segmentation when the program's logical structure and protection per part matter.

### 04-os-in-notes

> What mnemonic did our professor give for the deadlock conditions?

#### A

### Four necessary conditions (Coffman)

The mnemonic your professor gave is **"My Hostel Never Closes"**, with the initials matching the four conditions: Mutual exclusion, Hold and wait, No preemption, Circular wait [S1]. Your note adds that all four must hold at once for a deadlock to occur [S1].

### The four conditions in order

- **M**utual exclusion: a resource is held by one process at a time.
- **H**old and wait: a process holds one resource while waiting for another.
- **N**o preemption: a resource can't be taken away, only released.
- **C**ircular wait: P1 waits for P2, P2 for P3 … Pn for P1 [S1].

### Why it helps

Because all four must hold together, breaking any one of them prevents deadlock. Your note's prevention strategy does exactly this, for example ordering resources to stop circular wait [S1]. The mnemonic is a memory aid only; check the exact wording against your lecture slides.

#### B

The mnemonic your professor gave is **"My Hostel Never Closes"**, where each word stands for one of the four Coffman conditions: Mutual exclusion, Hold and wait, No preemption, Circular wait [S1]. All four must hold at the same time for a deadlock to occur [S1].

- **M**: Mutual exclusion, a resource is held by one process at a time [S1].
- **H**: Hold and wait, a process holds one resource while waiting for another [S1].
- **N**: No preemption, a resource can't be taken away, only released [S1].
- **C**: Circular wait, P1 waits for P2, P2 for P3, and so on until Pn waits for P1 [S1].

Because all four are needed, prevention works by breaking any one of them, such as ordering resources to stop circular wait [S1].

#### C

Prof. Iyer's mnemonic for the four deadlock conditions is **"My Hostel Never Closes"**, where each word gives one condition [S1].

| Word | Condition |
|---|---|
| My | Mutual exclusion |
| Hostel | Hold and wait |
| Never | No preemption |
| Closes | Circular wait |

All four conditions must hold at once for a deadlock to occur [S1].

### 05-os-exam5

> 5-mark answer on deadlocks (5 marks)

#### A

### Deadlocks

A deadlock is when a set of processes are all blocked, each waiting for a resource held by another process in the set. [S1]

For a 5-mark answer, the core is the four Coffman conditions. All four must hold at once: mutual exclusion, hold and wait, no preemption, and circular wait. Your note's mnemonic is "My Hostel Never Closes", from Prof. Iyer. [S1]

### Handling deadlocks

- Prevention: break one of the four conditions, for example by ordering resources to stop circular wait.
- Avoidance: the Banker's algorithm checks that the new state is safe before granting a request.
- Detection and recovery: build a wait-for graph, look for a cycle, then kill a process or preempt. [S1]

### How to structure a 5-mark answer

A good shape for 5 marks: (1) define deadlock in one sentence, (2) list the four conditions and say all must hold, with a one-line example of circular wait, (3) name one prevention method and explain how it breaks a condition, (4) mention avoidance (Banker's algorithm) or detection briefly. Common misconception: deadlock is not the same as starvation. In starvation a process waits indefinitely but the system as a whole still progresses; in deadlock the involved processes can never proceed.

#### B

A **deadlock** is a state in which a set of processes are all blocked, each waiting for a resource held by another process in the set [S1]. It can occur only when four conditions hold at the same time [S1].

### The four necessary conditions

1. **Mutual exclusion**: a resource is held by one process at a time.
2. **Hold and wait**: a process holds one resource while waiting for another.
3. **No preemption**: a resource cannot be taken away, only released by its holder.
4. **Circular wait**: P1 waits for P2, P2 waits for P3, and so on until Pn waits for P1 [S1].

Prof. Iyer's mnemonic for these is "My Hostel Never Closes" [S1]. All four must hold at once, so breaking any one of them prevents deadlock [S1].

### Handling deadlocks

- **Prevention**: break one of the four conditions, for example by ordering resources to stop circular wait [S1].
- **Avoidance**: the **Banker's algorithm** checks, before granting a request, that the new state is safe [S1].
- **Detection and recovery**: build a wait-for graph, look for a cycle, then kill a process or preempt a resource [S1].

#### C

A **deadlock** is a situation where a set of processes are all blocked, each waiting for a resource held by another process in the same set [S1]. It can only happen when four conditions hold at the same time, and the usual ways to handle it are prevention, avoidance and detection with recovery [S1].

### The four necessary conditions

1. **Mutual exclusion**: a resource is held by only one process at a time [S1].
2. **Hold and wait**: a process holds one resource while waiting for another [S1].
3. **No preemption**: a resource cannot be taken away from a process, only released by it [S1].
4. **Circular wait**: P1 waits for P2, P2 waits for P3, and so on until Pn waits for P1 [S1].

A handy way to remember them is Prof. Iyer's mnemonic, "My Hostel Never Closes" [S1]. All four must hold together, so breaking any one of them prevents deadlock.

### Handling deadlocks

- **Prevention** breaks one of the four conditions, for example by ordering resources so that circular wait cannot form [S1].
- **Avoidance** uses the Banker's algorithm, which checks before each request that the resulting state is safe [S1].
- **Detection and recovery** builds a wait-for graph, looks for a cycle, then kills a process or preempts a resource [S1].

**Answer: Deadlock needs all four of mutual exclusion, hold and wait, no preemption and circular wait at once; it is handled by prevention, avoidance or detection with recovery.**

### 06-os-numerical

> Round robin with quantum 4: P1 (burst 10), P2 (burst 4), P3 (burst 6), all arrive at time 0 in that order. Find the average waiting time.

#### A

The average waiting time is $\frac{26}{3} \approx 8.67$ time units. Round robin gives each process one slice of the quantum in turn, and waiting time is turnaround time minus burst time [S1].

**Given:** P1 burst 10, P2 burst 4, P3 burst 6, all arriving at time 0 in the order P1, P2, P3, with quantum $q = 4$.

**Approach:** Build the timeline of 4-unit slices, find each completion time, then compute waiting time = turnaround − burst, where turnaround = completion − arrival [S1].

1. Run the queue in slices of 4:
   - 0–4: P1 (remaining 6)
   - 4–8: P2 (finishes at 8)
   - 8–12: P3 (remaining 2)
   - 12–16: P1 (remaining 2)
   - 16–18: P3 (finishes at 18)
   - 18–20: P1 (finishes at 20)
2. Completion times: P1 = 20, P2 = 8, P3 = 18.
3. Turnaround time (arrival is 0): P1 = 20, P2 = 8, P3 = 18.
4. Waiting time = turnaround − burst:

| Process | Burst | Completion | Turnaround | Waiting |
|---|---|---|---|---|
| P1 | 10 | 20 | 20 | 10 |
| P2 | 4 | 8 | 8 | 4 |
| P3 | 6 | 18 | 18 | 12 |

5. Average waiting time = (10 + 4 + 12) / 3 = $\frac{26}{3} \approx 8.67$.

**Answer: average waiting time = 26/3 ≈ 8.67 time units**

A common mistake is forgetting that P3 rejoins the queue behind P1 after its first slice, which changes the order of the later slices.

#### B

The average waiting time is $\frac{26}{3} \approx 8.67$ time units. P1 waits 10, P2 waits 4 and P3 waits 12.

**Given**: Round Robin (RR) with time quantum $q = 4$. P1 (burst 10), P2 (burst 4) and P3 (burst 6) all arrive at time 0, in the queue order P1, P2, P3.

**Approach**: In RR, each process gets one quantum in turn. A process that is not finished goes to the back of the queue [S1]. Then find each process's completion time, compute turnaround time, and subtract burst time to get waiting time [S1].

**Step 1: Build the timeline (Gantt chart)**

- t=0: P1 runs for 4 and has 6 left. It goes to the back of the queue. Queue: P2, P3, P1.
- t=4: P2 runs for 4 and finishes at t=8. Queue: P3, P1.
- t=8: P3 runs for 4 and has 2 left. Queue: P1, P3.
- t=12: P1 runs for 4 and has 2 left. Queue: P3, P1.
- t=16: P3 runs for its remaining 2 and finishes at t=18. Queue: P1.
- t=18: P1 runs for its remaining 2 and finishes at t=20.

| Time | 0–4 | 4–8 | 8–12 | 12–16 | 16–18 | 18–20 |
|---|---|---|---|---|---|---|
| Process | P1 | P2 | P3 | P1 | P3 | P1 |

**Step 2: Waiting time for each process**

Waiting time = turnaround − burst, and turnaround = completion − arrival [S1]. All arrivals are 0, so turnaround equals completion.

| Process | Burst | Completion | Turnaround | Waiting |
|---|---|---|---|---|
| P1 | 10 | 20 | 20 | 10 |
| P2 | 4 | 8 | 8 | 4 |
| P3 | 6 | 18 | 18 | 12 |

**Step 3: Average**

$$\text{Average waiting} = \frac{10 + 4 + 12}{3} = \frac{26}{3}$$

**Answer: average waiting time = 26/3 ≈ 8.67 time units**

#### C

Round robin gives each process a time quantum in turn. The note defines the measures you need: waiting time = turnaround time − burst time, and turnaround = completion − arrival [S1]. Round robin is described as giving each process a time quantum q in turn, with good response time [S1].

Intuition: each process gets a 4-unit slice, then goes to the back of the queue. Trace it with the queue (P1, P2, P3):

- 0–4: P1 runs, 6 left, queue becomes P2, P3, P1.
- 4–8: P2 runs and finishes at 8 (burst 4). Queue: P3, P1.
- 8–12: P3 runs, 2 left. Queue: P1, P3.
- 12–16: P1 runs, 2 left. Queue: P3, P1.
- 16–18: P3 finishes at 18. Queue: P1.
- 18–20: P1 finishes at 20.

Completion times: P1 = 20, P2 = 8, P3 = 18. Arrival is 0 for all, so turnaround equals completion: 20, 8, 18.

Waiting times (turnaround − burst): P1 = 20 − 10 = 10, P2 = 8 − 4 = 4, P3 = 18 − 6 = 12.

Average waiting time = (10 + 4 + 12) / 3 = 26 / 3 ≈ **8.67**.

Why it matters: a common slip is to compute waiting time as completion minus burst, or to forget that a process re-enters the queue after each slice. Waiting time counts all the time a process spends ready but not running, including the slices given to others. Checking the total: the CPU is busy for 4 + 4 + 4 + 4 + 2 + 2 = 20 units, which matches the finish time of P1 at 20.

### 07-dsa-process-code

> Explain DFS step by step with Python code.

#### A

**Depth-first search (DFS)** explores a graph by going as deep as possible along one path, then backtracking to try the next unexplored branch. It uses a stack (or recursion) to remember where to backtrack to [S1].

Steps:

1. Push the start vertex onto a stack, and create an empty visited set.
2. Pop a vertex from the stack. If it is already visited, skip it.
3. Mark it visited and add it to the output order.
4. Push its unvisited neighbours onto the stack. Push them in reverse so the first neighbour is explored first.
5. Repeat steps 2 to 4 until the stack is empty.

Example graph (adjacency list, which takes O(V + E) space [S1]):

```python
graph = {
    'A': ['B', 'C'],
    'B': ['D', 'E'],
    'C': ['F'],
    'D': [],
    'E': ['F'],
    'F': [],
}

def dfs(graph, start):
    order = []
    visited = set()
    stack = [start]
    while stack:
        node = stack.pop()
        if node in visited:
            continue
        visited.add(node)
        order.append(node)
        for neighbour in reversed(graph[node]):
            if neighbour not in visited:
                stack.append(neighbour)
    return order

print(dfs(graph, 'A'))  # ['A', 'B', 'D', 'E', 'F', 'C']
```

Trace: A is visited first, then B (deepest branch), then D, which has no neighbours, so we backtrack to E, then F. Finally C is visited, and its neighbour F is already seen.

The running time is O(V + E) [S1]. A common mistake is leaving out the visited set: on a graph with a cycle, the search would loop forever.

#### B

Intuition: DFS is like exploring a maze by always taking the next unexplored corridor you can find, going as deep as possible, and only backing up when you hit a dead end. Your note captures this as "Goes deep first, then backtracks" [S1].

### DFS

Your note says DFS "uses a stack (or recursion)" and runs in O(V + E) time [S1]. The steps below turn that idea into code: start at a vertex, mark it visited, then recurse into each unvisited neighbour before returning. Recursion uses the call stack implicitly, which is why the note says "stack (or recursion)".

Here is a recursive version on an adjacency list (a dict mapping each vertex to its neighbours):

```python
def dfs(graph, start):
  visited = set()
  order = []

  def visit(v):
    visited.add(v)     # 1. mark v as seen
    order.append(v)     # 2. record the visit order
    for w in graph[v]:   # 3. look at each neighbour
      if w not in visited:
        visit(w)    # 4. go deep before trying the next neighbour

  visit(start)
  return order

g = {'A': ['B', 'C'], 'B': ['D'], 'C': ['D'], 'D': []}
print(dfs(g, 'A')) # ['A', 'B', 'D', 'C']
```

Each vertex is visited once and each edge is examined once, which gives the O(V + E) cost in your note.

A common misconception: DFS does not find shortest paths. BFS does that for unweighted graphs [S1]. DFS just explores in depth-first order.

Why it matters: the same skeleton adapts to the uses in your note. Recording finish times instead of visit order gives topological sort, and spotting an edge back to a vertex still on the current path gives cycle detection [S1].

#### C

DFS explores a graph by going as deep as possible along one path before backtracking to try the next branch. You can implement it with an explicit **stack** or with **recursion**, which uses the call stack implicitly . Each vertex and edge is processed once, so it runs in $O(V + E)$ time .

**Steps (iterative, with a stack):**

1. Push the start vertex onto the stack and mark it visited.
2. Pop a vertex from the top of the stack and process it.
3. For each unvisited neighbour of that vertex, mark it visited and push it.
4. Repeat until the stack is empty.

```python
def dfs(graph, start):
    visited = set()
    stack = [start]
    order = []
    while stack:
        node = stack.pop()
        if node in visited:
            continue
        visited.add(node)
        order.append(node)
        for neighbour in graph[node]:
            if neighbour not in visited:
                stack.append(neighbour)
    return order

g = {'A': ['B', 'C'], 'B': ['D'], 'C': ['D'], 'D': []}
print(dfs(g, 'A'))  # ['A', 'C', 'D', 'B']
```

**Recursive version:** the same idea, where the call stack does the backtracking:

```python
def dfs_rec(graph, node, visited=None, order=None):
    if visited is None:
        visited, order = set(), []
    visited.add(node)
    order.append(node)
    for neighbour in graph[node]:
        if neighbour not in visited:
            dfs_rec(graph, neighbour, visited, order)
    return order
```

**Common mistake:** the iterative version checks `visited` when popping, so a vertex may be pushed more than once but is only processed once. Marking vertices only when they are pushed in a different order would change the traversal.

DFS is used for cycle detection, topological sort and connected components .

### 08-dsa-concept

> Why does Dijkstra's algorithm fail with negative edge weights?

#### A

Dijkstra's algorithm fails with negative edge weights because it treats a vertex's distance as final as soon as it is picked, but a negative edge found later can still give a shorter path to that vertex [S1]. Your note says the same: it is greedy and "fails with negative edge weights" [S1].

Not in your notes. From general knowledge: the greedy step assumes that the smallest unvisited distance can never be improved. With only non-negative weights, any longer route through unvisited vertices cannot beat it, since adding edges never shortens a path. A negative edge breaks that guarantee.

**Worked example.** Take edges S→A (weight 1), S→B (weight 4) and B→A (weight −5), starting at S.

1. Pop S (distance 0). Set dist(A) = 1 and dist(B) = 4.
2. Pop A (distance 1) and mark it finalised.
3. Pop B (distance 4) and relax B→A: 4 + (−5) = −1.
4. A is already finalised, so the better distance −1 is ignored.

Dijkstra reports 1 for A, but the true shortest distance is −1 via S→B→A.

A common mistake is thinking Dijkstra only fails on negative cycles. Negative edges alone are enough to break it. For graphs with negative weights, use Bellman-Ford, as Prof. Rao's rule says [S1].

#### B

Dijkstra's algorithm fails with negative edge weights because it assumes that once a vertex is finalised, its shortest distance can never get smaller. A negative edge found later can undo that assumption. [S1]

**Why the greedy choice breaks**

Dijkstra works greedily: it repeatedly picks the unvisited vertex with the smallest distance and relaxes its outgoing edges. [S1] That pick is only safe if no longer route can later beat the current distance. With non-negative weights, extending a path never makes it shorter, so the picked vertex is final.

A negative edge breaks this. A path that looks longer now can become shorter after a negative edge later on.

**Example**

Take vertices S, A, B with edges S→A (weight 2), S→B (weight 5), and B→A (weight -4).

- Dijkstra finalises A at distance 2 first, since it is the smallest.
- But the route S→B→A has length $5 + (-4) = 1$, which is shorter.
- Once A is finalised, Dijkstra never revisits it, so it reports 2 instead of 1.

**Fix**

For graphs with negative weights, use Bellman-Ford, as Prof. Rao's rule says. [S1] It relaxes every edge $V-1$ times, so it can handle negative weights. It also detects negative cycles.

**Answer: Dijkstra's greedy step assumes distances never decrease later, so a negative edge can make a finalised vertex wrong.**

#### C

### Dijkstra

Dijkstra's algorithm is **greedy**: it repeatedly picks the unvisited vertex with the smallest distance found so far and relaxes its edges. Your note says it fails with negative edge weights , and Prof. Rao's rule puts that case under Bellman-Ford .

**Intuition:** once Dijkstra has picked a vertex and fixed its distance, it never looks at that vertex again. That is only safe if no later path can get shorter. A negative edge can make a later path cheaper, so the fixed distance was wrong.

**Precise version:** take a graph with edges A→B weight 2, A→C weight 5, and C→B weight -4. Dijkstra starts at A and settles B at distance 2, since B is the smallest unvisited vertex. But the path A→C→B has total 5 + (-4) = 1, which is shorter. Once B is settled, its distance is never revised, so the algorithm returns 2 and is wrong.

**Why it matters:** this is why the note's rule matters. Check the edge weights before choosing the algorithm. With no negative weights, Dijkstra's greedy choice is correct and fast, at O((V + E) log V) with a binary heap. With negative weights, use Bellman-Ford, which relaxes every edge repeatedly and handles them correctly.

### 09-dsa-in-notes

> What rule did Prof. Rao give for choosing a shortest-path algorithm?

#### A

### Graphs

Prof. Rao's rule for choosing a shortest-path algorithm is: **"No weights? BFS. Weights, none negative? Dijkstra. Negative weights? Bellman-Ford."** [S1]

### Dijkstra

Dijkstra is the middle case in the rule: it applies when weights exist but none are negative. It is greedy: it repeatedly picks the unvisited vertex with the smallest distance and relaxes its edges. With a binary heap it runs in O((V + E) log V), and it fails with negative edge weights. [S1]

### Why the order matters

Read the rule as a decision by the kind of weights. Plain BFS is enough when every edge counts the same, since level-by-level search finds the fewest edges. Dijkstra is needed once edges have different costs, but it assumes that once a vertex is settled its distance cannot be improved later, which negative edges break. Bellman-Ford tolerates negative weights, at a higher cost than Dijkstra.

#### B

Prof. Rao's rule is to choose by the kind of edge weights the graph has: no weights means BFS, non-negative weights means Dijkstra, and negative weights mean Bellman-Ford. 

1. **No weights:** use BFS, which gives shortest paths in an unweighted graph. 
2. **Weights, none negative:** use Dijkstra. 
3. **Negative weights:** use Bellman-Ford. 

Dijkstra is greedy and fails with negative edge weights, which is why the rule switches to Bellman-Ford in that case. 

- BFS runs in O(V + E). 
- Dijkstra with a binary heap runs in O((V + E) log V). 

**Rule of thumb:** check the weights first, then pick the algorithm.

#### C

Prof. Rao's rule chooses the algorithm by checking the edge weights: no weights means BFS, non-negative weights mean Dijkstra, and negative weights mean Bellman-Ford [S1].

- **No weights:** use BFS. It gives shortest paths in an unweighted graph [S1].
- **Weights, none negative:** use Dijkstra. It is greedy and runs in O((V + E) log V) with a binary heap [S1].
- **Some negative weights:** use Bellman-Ford. Dijkstra fails when an edge weight is negative, which is why the rule moves to Bellman-Ford [S1].

Your note does not give Bellman-Ford's complexity.

### 10-dsa-exam10

> Graph traversal: BFS and DFS (10 marks)

#### A

### BFS

Intuition: BFS explores a graph like ripples spreading from a stone, finishing every vertex one step away before any vertex two steps away. It uses a **queue** (first in, first out) and visits the graph level by level. In an unweighted graph this gives **shortest paths**, and it runs in O(V + E) [S1].

### DFS

Intuition: DFS dives as deep as it can along one path, then backtracks to try the next branch. It uses a **stack**, either explicit or the call stack via recursion [S1]. It is the traversal behind cycle detection, topological sort and connected components, and it also runs in O(V + E) [S1].

### Choosing a traversal

Prof. Rao's rule in the note: "No weights? BFS. Weights, none negative? Dijkstra. Negative weights? Bellman-Ford." [S1]. The note's rule is about shortest paths. For that purpose BFS is the answer when edges have no weights.

### Common misconception

BFS and DFS both visit every vertex, but only BFS gives shortest paths in an unweighted graph. DFS finds a path, not necessarily the shortest one. Also, the queue versus stack difference is what drives the visiting order, so it is worth remembering which structure goes with which traversal.

#### B

Graph traversal visits every vertex reachable from a start vertex. The two standard methods are **BFS** (breadth-first search) and **DFS** (depth-first search), and they differ only in which discovered vertex they process next. BFS takes the oldest discovered vertex, while DFS takes the newest [S1].

## Breadth-first search (BFS)

BFS uses a **queue** and visits the graph level by level, so every vertex at distance $k$ from the start is visited before any vertex at distance $k+1$ [S1]. The steps are:

1. Enqueue the start vertex and mark it visited.
2. Dequeue a vertex and process it.
3. Enqueue each unvisited neighbour, marking it visited as it is enqueued.
4. Repeat until the queue is empty.

Because of this order, BFS gives shortest paths in an unweighted graph [S1]. Its running time is $O(V + E)$ [S1].

## Depth-first search (DFS)

DFS uses a **stack**, either explicit or the call stack through recursion [S1]. It goes as deep as possible along one path, then backtracks to try the remaining branches [S1]. It runs in $O(V + E)$ time [S1] and is the basis for cycle detection, topological sort and finding connected components [S1].

## Worked example

Consider the undirected graph with edges A–B, A–C, B–D, C–D and D–E. Using an adjacency list, neighbours are taken in the order listed:

- A: B, C
- B: A, D
- C: A, D
- D: B, C, E
- E: D

**BFS from A:** queue A → B, C → D → E. Visit order: **A, B, C, D, E**. Levels: A (0), B and C (1), D (2), E (3).

**DFS from A:** A → B → D → C (C's neighbours A and D are already visited, so backtrack to D) → E. Visit order: **A, B, D, C, E**.

Both visit all five vertices in $O(V + E)$ time, but the orders differ.

## Comparison

| Aspect | BFS | DFS |
|---|---|---|
| Data structure | Queue | Stack or recursion |
| Exploration | Level by level | Deep first, then backtrack |
| Shortest path (unweighted) | Yes | No |
| Typical uses | Shortest paths, level order | Cycle detection, topological sort, components |
| Time | $O(V + E)$ | $O(V + E)$ |

Use BFS when distance in edges matters. Use DFS when you need to explore structure, such as cycles or ordering constraints.

## Advantages and disadvantages

- **BFS advantage:** it finds the fewest-edge path to every vertex. **Disadvantage:** the queue can hold a whole level, which may use a lot of memory on wide graphs.
- **DFS advantage:** it needs little extra memory beyond the current path, and it suits problems about structure. **Disadvantage:** it does not give shortest paths, and deep recursion can exceed the call-stack limit on large graphs.

Prof. Rao's rule summarises the choice for shortest paths: "No weights? BFS. Weights, none negative? Dijkstra. Negative weights? Bellman-Ford" [S1].

## Conclusion

BFS and DFS share the same $O(V + E)$ cost and differ in traversal order, which is set by a queue or a stack. BFS suits shortest paths in unweighted graphs, while DFS suits structural problems such as cycles and components.

#### C

A **graph traversal** visits every vertex reachable from a start vertex exactly once. The two standard strategies are **Breadth-First Search (BFS)**, which explores level by level using a queue, and **Depth-First Search (DFS)**, which goes as deep as possible before backtracking using a stack or recursion [S1: b4][S1: b6].

## Breadth-First Search (BFS)

BFS starts at a source vertex, enqueues it, and repeatedly dequeues a vertex and enqueues its unvisited neighbours. Because it expands one level completely before the next, it finds the **shortest path in an unweighted graph** [S1: b4]. Its running time is $O(V + E)$ [S1: b4].

## Depth-First Search (DFS)

DFS follows one branch to its end, then backtracks to try the next unexplored edge. It can use an explicit stack or the call stack via recursion [S1: b6]. It is the basis for **cycle detection**, **topological sort** and **connected components**, and it also runs in $O(V + E)$ [S1: b6].

## Worked example

Consider the undirected graph with edges A-B, A-C, B-D, C-D and D-E, starting at A.

- **BFS queue order:** A, then B and C, then D, then E. Visit order: A, B, C, D, E.
- **DFS (stack) order:** A, then B, then D, then C (C's neighbour D is already visited), then E. Visit order: A, B, D, C, E.

Both visit all five vertices, but in different orders, and only BFS guarantees the fewest edges to each vertex.

## Choosing between them

| Aspect | BFS | DFS |
|---|---|---|
| Data structure | Queue | Stack or recursion |
| Exploration | Level by level | Deep first, then backtrack |
| Shortest path (unweighted) | Yes | No |
| Typical uses | Shortest path, level order | Cycle detection, topological sort, components |
| Time | $O(V + E)$ | $O(V + E)$ |

Prof. Rao's rule helps pick the algorithm for path problems: no weights means BFS, positive weights means Dijkstra, and negative weights mean Bellman-Ford [S1: b7]. Dijkstra is greedy and uses a binary heap in $O((V + E)\log V)$, but it fails with negative edge weights [S1: b9].

## Conclusion

BFS and DFS both run in $O(V + E)$ on an adjacency list. BFS is the choice when level or shortest-path information matters, while DFS suits structural problems such as cycles and ordering.

### 11-cn-compare

> TCP vs UDP

#### A

**TCP** is connection-oriented and reliable, while **UDP** is connectionless and gives no delivery guarantees, trading reliability for speed [S1].

| Aspect | TCP | UDP |
|---|---|---|
| Connection | Set up with a three-way handshake: SYN, SYN-ACK, ACK [S1] | Connectionless, no setup [S1] |
| Reliability and order | Reliable, in-order delivery [S1] | No reliability or ordering [S1] |
| Flow and congestion control | Receiver window and congestion control [S1] | Not in your notes. From general knowledge: UDP has neither |
| Header | Not in your notes. From general knowledge: at least 20 bytes | 8 bytes [S1] |
| Typical uses | Not in your notes. From general knowledge: web pages and email | DNS, video calls, games [S1] |

Both work at the transport layer, delivering data between processes using port numbers [S1]. Use **TCP** when every byte must arrive intact and in order, and **UDP** when speed matters more than reliability, as in live video or games [S1].

#### B

TCP is a **connection-oriented**, reliable transport protocol that guarantees in-order delivery, while UDP is **connectionless** and sends datagrams with no delivery guarantees, trading reliability for speed. [S1]

| Aspect | TCP | UDP |
|---|---|---|
| Connection | Set up first with a three-way handshake (SYN, SYN-ACK, ACK) [S1] | None; packets are sent straight away [S1] |
| Reliability | Reliable delivery [S1] | No reliability [S1] |
| Ordering | In-order delivery [S1] | No ordering [S1] |
| Flow control | Yes, via the receiver window [S1] | Not described in your note |
| Congestion control | Yes, slow start and congestion avoidance [S1] | Not described in your note |
| Header | Larger (not stated in your note) | 8-byte header [S1] |
| Typical use | Web and other cases needing full delivery | DNS, video calls, games [S1] |

Use TCP when every byte must arrive in order, and UDP when speed or low delay matters more than losing an occasional packet.

Both protocols provide **process-to-process** delivery using **port numbers**. [S1]

#### C

### TCP

TCP is **connection-oriented** and **reliable**, with **in-order delivery**, **flow control** (via the receiver window) and **congestion control**. A connection is set up with a three-way handshake: SYN, SYN-ACK, ACK. [S1]

For congestion control, your note says slow start doubles cwnd every RTT until ssthresh, then congestion avoidance adds 1 MSS per RTT. On loss, ssthresh is set to cwnd/2. [S1]

### UDP

UDP is **connectionless** and gives no reliability or ordering. Its header is 8 bytes. Your note lists DNS, video calls and games as uses, where speed matters more than reliability. [S1]

### The core trade-off

Intuition: TCP is like registered post with a signature and tracking, where every piece arrives in order but waiting costs time. UDP is like dropping leaflets from a plane: fast and cheap, but some may never arrive and they may come out of order.

A common misconception is that UDP is simply 'bad'. It is a deliberate choice. A video call would rather skip a lost frame than pause the whole stream to wait for a retransmission.

### 12-cn-process

> Explain the TCP three-way handshake.

#### A

The **three-way handshake** sets up a TCP connection before any data is sent. The client and server exchange three segments, **SYN**, **SYN-ACK** and **ACK**, so that both sides agree to connect. [S1]

1. The client sends a **SYN** segment to ask the server to open a connection. [S1]
2. The server replies with a **SYN-ACK**, which accepts the request (the ACK part) and also sends its own SYN. [S1]
3. The client sends an **ACK** to confirm the server's SYN. The connection is now open and data can flow. [S1]

Not in your notes. From general knowledge: each SYN carries an initial sequence number, and each ACK confirms the other side's number, so both sides agree where byte counting starts.

```mermaid
sequenceDiagram
  Client->>Server: SYN (seq=100)
  Server->>Client: SYN-ACK (seq=300, ack=101)
  Client->>Server: ACK (ack=301)
```

The diagram shows example numbers. The client's SYN uses seq=100, so the server's ACK confirms ack=101.

#### B

The **three-way handshake** is how TCP opens a connection before any data is sent. The client and server exchange three segments, SYN, SYN-ACK and ACK, so that both sides know the other is ready [S1].

1. **SYN:** The client sends a segment with the SYN flag set, asking to open a connection [S1].
2. **SYN-ACK:** The server replies with the SYN and ACK flags both set. It acknowledges the client's request and sends its own request to open.
3. **ACK:** The client acknowledges the server's SYN. The connection is now established and data can flow in both directions [S1].

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Server
    C->>S: SYN
    S->>C: SYN-ACK
    C->>S: ACK
    Note over C,S: Connection established
```

Not in your notes. From general knowledge: each segment carries a sequence number. The SYN and SYN-ACK exchange starting sequence numbers for each direction, and each ACK carries the next number the sender expects. This is how TCP later detects loss and keeps data in order. Three steps are needed because each side must both send its own SYN and acknowledge the other's, so the server's SYN and ACK can be combined into one segment but the client's final ACK must still be sent.

#### C

### TCP

TCP sets up a **connection** before any data moves. The note names the setup as a **three-way handshake** made of three messages: SYN, SYN-ACK, and ACK . The note also says TCP is connection-oriented, which is why this step exists .

Intuition: it is like confirming a phone call. One side says "can you hear me?", the other says "yes, can you hear me?", and the first says "yes, go ahead". Both sides now know the line works in both directions.

The steps, with the client starting:
- **SYN**: the client sends a segment with the SYN flag set and its initial sequence number (ISN), say x.
- **SYN-ACK**: the server replies with SYN and ACK flags set, its own ISN, say y, and acknowledgement number x+1.
- **ACK**: the client sends an ACK with acknowledgement number y+1. The connection is now established and data can flow.

Why each side needs both numbers: each sequence number is used to track in-order delivery, which the note lists as a TCP feature . The handshake is how the two ends agree on those starting numbers.

A common misconception: the handshake is not only a "hello". It also synchronises sequence numbers, and it costs one round trip (RTT) before the first data byte can be sent.

### 13-cn-not-in-notes

> How does QUIC achieve 0-RTT connection setup?

#### A

**0-RTT** in QUIC lets a client that has connected before send application data in its very first packet, before a full handshake round trip completes. It only works on resumed connections, because the client must already hold credentials from the server.

Not in your notes. From general knowledge:

A TCP connection needs a **three-way handshake** (SYN, SYN-ACK, ACK) before data flows [S1], and TLS adds more round trips on top. QUIC merges the transport and TLS 1.3 handshakes into one exchange and runs over UDP, which is connectionless [S1].

1. **First visit:** the client and server complete a 1-RTT handshake. The server then sends a **session ticket** and transport parameters.
2. **Caching:** the client stores the ticket and the pre-shared key derived from it.
3. **Reconnect:** the client's first packet carries the ticket and encrypted request data, so no handshake round trip is needed before sending.
4. **Server check:** the server validates the ticket and can respond immediately, so the data arrives without waiting.

The trade-off is that 0-RTT data can be **replayed** by an attacker. Servers therefore accept it only for requests that are safe to repeat, such as an idempotent GET, and this early data lacks full forward secrecy until the handshake finishes.

#### B

Not in your notes. From general knowledge: QUIC gets 0-RTT by reusing cryptographic details from an earlier connection, so the client can send application data in its very first packet.

Your note covers TCP's three-way handshake, which must finish before data can flow [S1]. QUIC avoids that wait on a resumed connection.

1. **Earlier session:** the client has saved a session ticket or server config from a previous visit.
2. **First packet:** the client sends its handshake hello together with early application data, encrypted with a key derived from the saved secret.
3. **Server accepts:** the server can read that data straight away, so no round trip is spent before sending it.
4. **Reply:** the server returns its handshake, and the connection is fully established.

Comparing setup costs before data is sent:

| Setup | Round trips before data |
|---|---|
| TCP + TLS 1.3 | 2 RTT (TCP handshake, then TLS) |
| QUIC, first connection | 1 RTT |
| QUIC, resumed (0-RTT) | 0 RTT |

Two caveats matter. Early data can be replayed by an attacker, so only send requests that are safe to repeat, such as a plain GET. The server can also reject early data, in which case the client resends it after the handshake. 0-RTT removes the wait before sending, but the server's response still takes time to arrive.

#### C

### What the note already says

Your note says TCP sets up a connection with a three-way handshake (SYN, SYN-ACK, ACK) before data flows [S1]. It also says UDP is connectionless, with no reliability or ordering and an 8-byte header [S1]. The note doesn't mention QUIC, so the rest of this answer comes from my own knowledge.

### Intuition

Normally a client must finish a handshake with the server before it can send a request. 0-RTT means the client sends its first request in the very first packet, because it already knows enough from an earlier visit to skip waiting for the handshake to finish.

### How it works

- On a first visit, QUIC combines the transport and TLS 1.3 handshakes, so the connection is usually ready after 1 round trip (1-RTT).
- At the end of that handshake, the server sends the client a session ticket and resumption secret.
- On a later visit, the client uses that cached secret to derive early keys. It sends the Initial packet and encrypted application data (0-RTT packets) together, without waiting for a reply.
- The server checks the ticket and can answer the request right away. The full handshake then finishes in the background.

The saving is one round trip before the first request. Because the client talks to the server over UDP, QUIC supplies its own connection state, reliability and encryption on top of it.

### Why it matters and the catch

On a long-delay link, one saved round trip can matter a lot. The cost is that 0-RTT data can be replayed by an attacker, since the server cannot fully confirm it is fresh. So servers usually accept 0-RTT only for idempotent requests, such as a plain GET, and not for anything that changes state, like a payment. 0-RTT data also has weaker forward secrecy than the rest of the connection.

### 14-dl-concept

> What is the vanishing gradient problem?

#### A

Intuition: when the learning signal has to travel back through many layers and gets shrunk at every step, the early layers receive almost nothing to learn from, so they barely change.

### Vanishing gradients

Your note gives the cause: with sigmoid or tanh activations, the derivatives are less than 1. Backpropagation multiplies these derivatives layer by layer through the chain rule [S1]. Multiply many numbers below 1 and the product shrinks toward zero, so gradients in the early layers become tiny.

### Vanishing gradients

Why it matters: gradient descent updates each weight by $w \leftarrow w - \eta \frac{\partial L}{\partial w}$ [S1]. If the gradient is near zero, the update is near zero, so early layers learn very slowly or not at all, even though the output layers still learn.

### Vanishing gradients

Remedies listed in your note: ReLU activations, good initialisation (He or Xavier), batch normalisation and residual connections [S1].

A common misconception: the problem is not that the loss is wrong or that the output layer cannot learn. It is specifically the backward flow of gradients through many layers. The opposite issue, exploding gradients, happens when the multiplied factors are larger than 1, and it is handled with gradient clipping.

#### B

The **vanishing gradient problem** is when the gradients that flow back to the early layers of a deep network become so small that those weights barely learn. Your note links it to the activation functions: with sigmoid or tanh the derivatives are below 1, so multiplying many of them together shrinks the signal .

Think of the chain rule as passing a message backwards through a chain of relays. Each relay multiplies the message by a factor less than 1, so after many layers almost nothing reaches the start. Backpropagation computes $\frac{\partial L}{\partial w}$ layer by layer from the output , so a tiny factor at each layer compounds into a tiny gradient for the first layers.

**Worked example:** the sigmoid derivative is at most $0.25$. Over 10 layers the product is at most

$$0.25^{10} \approx 9.5 \times 10^{-7}$$

so the earliest weight update is almost zero, and gradient descent $w \leftarrow w - \eta \frac{\partial L}{\partial w}$ hardly moves it.

**Common fixes from your note:** ReLU (its derivative is 1 for positive inputs), good initialisation (He or Xavier), batch normalisation and residual connections .

#### C

The **vanishing gradient problem** is when the gradients reaching the early layers of a deep network become extremely small, so those weights barely change during training. 

Backpropagation applies the chain rule backwards from the output, layer by layer . The gradient for an early weight is therefore a product of one derivative per layer it passes through. If each of those derivatives is below 1, the product shrinks quickly as the network gets deeper. 

Worked example (illustrative): assume each layer contributes a local derivative of 0.25. Not in your notes. From general knowledge: 0.25 is the largest value a sigmoid derivative can reach.

$$
\left(0.25\right)^{10}=\frac{1}{4^{10}}=\frac{1}{1048576}\approx 9.5\times10^{-7}
$$

After 10 layers the gradient is about a millionth of its original size, so the first layers learn almost nothing.

The note lists the common fixes: use ReLU instead of sigmoid or tanh, use He or Xavier initialisation, and add batch norm and residual connections.

### 15-dl-numerical

> With learning rate 0.1, a weight of 0.5 and a gradient of 2, what is the weight after one gradient descent step?

#### A

**Given:** $w = 0.5$, $\eta = 0.1$, $\frac{\partial L}{\partial w} = 2$

**Approach:** Apply the gradient descent update rule from your note: $w \leftarrow w - \eta \frac{\partial L}{\partial w}$ .

**Step 1:** Work out the step size: $\eta \frac{\partial L}{\partial w} = 0.1 \times 2 = 0.2$.

**Step 2:** Subtract it from the current weight: $w_{\text{new}} = 0.5 - 0.2 = 0.3$.

**Answer: $w = 0.3$ after one step.**

#### B

**Given:** learning rate $\eta = 0.1$, weight $w = 0.5$, gradient $\frac{\partial L}{\partial w} = 2$.

**Approach:** Apply the gradient descent update from your note: $w \leftarrow w - \eta \frac{\partial L}{\partial w}$ [S1].

1. Multiply the learning rate by the gradient: $0.1 \times 2 = 0.2$.
2. Subtract this step from the current weight: $0.5 - 0.2 = 0.3$.

Because the gradient is positive, the weight moves down, which is the direction that reduces the loss.

**Answer: $w = 0.3$**

#### C

### Gradient descent

The learner's question is a direct application of the update rule in the note. The rule is $w \leftarrow w - \eta \frac{\partial L}{\partial w}$, where $\eta$ is the learning rate . Here $\eta = 0.1$, $w = 0.5$ and $\frac{\partial L}{\partial w} = 2$, so the new weight is $0.5 - 0.1 \times 2 = 0.5 - 0.2 = 0.3$.

Intuition: the gradient tells you which way the loss rises fastest, so you step the opposite way. A positive gradient of 2 means increasing the weight would increase the loss, so the weight moves down. The learning rate controls how big the step is: 0.1 times 2 gives a step of 0.2.

Common mistake: forgetting the minus sign and getting 0.7. Gradient descent moves against the gradient, so the weight decreases when the gradient is positive. Also check you multiply by the learning rate before subtracting.

### 16-dl-hinglish

> Backpropagation kya hota hai? Simple mein samjhao · Hinglish learner

#### A

**Backpropagation** ek method hai jisse neural network ko pata chalta hai ki kis weight ki wajah se error aaya aur usko kitna change karna hai. Yeh output par loss nikaal kar use peeche ki taraf layer-by-layer bhejta hai, chain rule ka use karke .

**Simple analogy:** Team ka project fail ho gaya. Manager pehle dekhta hai ki final result kitna galat hai, phir har member ka hissa dekhta hai ki kisne kitna error badhaya. Backpropagation bhi loss ka "blame" har weight tak wapas bhejta hai.

1. Forward pass: input se output tak $z = w\cdot x + b$ aur $a = f(z)$ compute karo .
2. Loss $L$ nikalo, yaani output aur target ka difference.
3. Output layer se shuru karke har weight ka $\frac{\partial L}{\partial w}$ chain rule se nikalo, peeche ki taraf jaate hue .
4. Gradient descent se weight update karo: $w \leftarrow w - \eta \frac{\partial L}{\partial w}$.

**Example (mera banaya hua):**

**Given:** $w=2$, $x=3$, target $t=10$, $\eta=0.01$, $a=wx$, $L=(a-t)^2$

**Approach:** $\frac{\partial L}{\partial w}=\frac{\partial L}{\partial a}\cdot\frac{\partial a}{\partial w}$

$a = 2 \times 3 = 6$

$\frac{\partial L}{\partial a}=2(a-t)=2(6-10)=-8$

$\frac{\partial a}{\partial w}=x=3$

$\frac{\partial L}{\partial w}=-8 \times 3=-24$

$w \leftarrow 2-0.01(-24)=2.24$

**Answer: naya weight $w = 2.24$ hai.**

**Common mistake:** Backprop sirf gradient nikaalta hai, weight update nahi karta. Update gradient descent karta hai, toh dono ko alag samjho.

#### B

Backpropagation ek method hai jisse neural network ko yeh pata chalta hai ki har weight ko kitna badalna hai taaki loss kam ho. Yeh **chain rule** ko peeche (output se input ki taraf) lagakar har weight ka gradient nikalta hai. 

Simple words mein: network ne prediction kiya, us ki galti (loss) nikali, aur phir galti ka blame har layer ke weights mein peeche ki taraf baanta.

1. Forward pass: input $x$ se output tak prediction nikalo, jaise $z = w\cdot x + b$ aur $a = f(z)$. 
2. Loss compute karo, jaise $L$.
3. Output layer se shuru karke, har layer ke liye $\frac{\partial L}{\partial w}$ nikalo, chain rule se. 
4. In gradients ko gradient descent mein use karo: $w \leftarrow w - \eta \frac{\partial L}{\partial w}$. 

**Example:** Agar ek weight $w$ ka loss par effect $\frac{\partial L}{\partial w} = 0.4$ hai aur learning rate $\eta = 0.1$ hai, to naya weight hoga $w - 0.1 \times 0.4 = w - 0.04$.

Dhyan rahe: deep network mein yeh chain rule bahut saari derivatives multiply karta hai, isi se vanishing gradients ki problem aati hai, jo sigmoid/tanh mein zyada hoti hai.

#### C

### Backpropagation

Backpropagation ka matlab hai **chain rule ko network mein peeche ki taraf lagana**. Pehle loss compute hota hai, phir har weight layer ke liye ∂L/∂w nikaala jaata hai, output layer se shuru karke. [S1]

Intuition ke liye: maan lo network ek lambi chain of calculations hai. Agar output galat hai, toh pata karna hai ki kaunsa weight kitna dosh de raha hai. Backprop ye kaam ek baar peeche jaake karta hai, taaki har weight ka gradient mil jaaye, aur phir gradient descent usse weights update karta hai.

### Gradient descent

Backprop se mile gradient ka use weights update karne mein hota hai: $w \leftarrow w - \eta \frac{\partial L}{\partial w}$, jahan η learning rate hai. [S1]

Ek common confusion: backprop **gradient nikaalta hai**, weights update nahi karta. Update ka kaam gradient descent ka hai. Dono ko alag rakho, exam mein yeh farak aksar poocha jaata hai.

### 17-fin-numerical

> What is the present value of ₹11,000 received in 2 years at 10% interest per year?

#### A

**Given:** $FV = ₹11{,}000$, $n = 2$ years, $r = 10\% = 0.10$ per year [S1]

**Approach:** Use the present value formula from your note: $PV = \frac{FV}{(1 + r)^n}$ [S1]

1. Work out the discount factor: $(1.10)^2 = 1.21$
2. Divide the future value by it: $PV = \frac{11000}{1.21}$
3. Evaluate: $PV \approx 9090.91$

So ₹9,090.91 invested today at 10% grows to ₹11,000 in two years. Check: $9090.91 \times 1.21 \approx 11000$.

**Answer: PV ≈ ₹9,090.91**

#### B

### Intuition

Money today is worth more than the same money later, because it can earn interest. So a sum due in 2 years must be shrunk back to today's value before you compare it with money you have now.

### The formula

Present value is found by discounting the future value: $PV = \frac{FV}{(1 + r)^n}$, where FV is the future amount, r is the interest rate per period, and n is the number of periods. This is the reverse of future value, $FV = PV(1 + r)^n$.

### Worked example

Here FV = ₹11,000, r = 0.10 and n = 2:

$PV = \frac{11{,}000}{(1.10)^2} = \frac{11{,}000}{1.21} \approx ₹9{,}090.91$

Check: ₹9,090.91 grows to ₹10,000 after year 1 and to ₹11,000 after year 2 at 10%. So receiving ₹11,000 in 2 years is worth about ₹9,090.91 today at this rate.

### Why it matters

Discounting puts cash flows received at different times on the same footing. NPV = sum of discounted cash flows − initial investment, and a project is accepted if NPV > 0. Each future cash flow in that sum is discounted with this same formula.

#### C

The **present value** of ₹11,000 received in 2 years at 10% is about ₹9,090.91. This is the amount you would need to invest today to reach ₹11,000 in two years.

**Given:** FV = ₹11,000, n = 2 years, r = 10% = 0.10

**Approach:** Money today is worth more than the same money later, because it can earn interest [S1]. So you discount the future value using $PV = \frac{FV}{(1 + r)^n}$ [S1].

Step 1: Find the compounding factor for 2 years.
$$(1 + 0.10)^2 = 1.21$$

Step 2: Divide the future value by that factor.
$$PV = \frac{11000}{1.21} \approx 9090.91$$

Check: $9090.91 \times 1.21 \approx 11000$.

**Answer: PV ≈ ₹9,090.91**

### 18-fin-concept

> What is NPV and why does it matter?

#### A

**Net present value (NPV)** is the value a project adds today: the sum of its future cash flows, each discounted to present value, minus the initial investment [S1]. You accept a project when its NPV is greater than zero [S1].

The reason it matters is that money received later is worth less than money today, because it can earn interest [S1]. NPV converts every future cash flow into today's money, so the returns and the cost can be compared on the same footing.

$$NPV = \sum_{t=1}^{n} \frac{CF_t}{(1+r)^t} - I_0$$

**Worked example:** invest 1,000 today, receive 450 at the end of each of the next 3 years, with a discount rate of 10%.

- Year 1: $450 / 1.10 = 409.09$
- Year 2: $450 / 1.21 = 371.90$
- Year 3: $450 / 1.331 = 338.09$
- Sum of present values = 1,119.08, so NPV = 1,119.08 − 1,000 = 119.08

**Answer: NPV ≈ +119.08, so accept the project.**

Not in your notes. From general knowledge: the discount rate $r$ is usually the project's required return or cost of capital, reflecting how risky its cash flows are.

Common mistake: adding the undiscounted cash flows (1,350 here) and comparing them with the investment. That ignores the time value of money and overstates the value.

#### B

**NPV (net present value)** is the value today of all a project's future cash flows, minus the cost to start it. It matters because it tells you, in today's money, whether a project adds value: accept it if NPV > 0 [S1].

### How it works

1. Discount each future cash flow back to today using the present value formula $PV = \frac{FV}{(1 + r)^n}$ [S1].
2. Add up those discounted cash flows.
3. Subtract the initial investment.
4. Decide: NPV > 0 means accept; NPV < 0 means reject.

### Worked example

**Given:** initial investment of 1,000, one cash flow of 1,210 in 2 years, discount rate $r = 10\%$.

$$PV = \frac{1210}{(1.10)^2} = \frac{1210}{1.21} = 1000$$

$$NPV = 1000 - 1000 = 0$$

**Answer: NPV = 0, so the project only earns the 10% required return and adds no extra value.**

### Why it matters

Money today is worth more than the same money later, because it can earn interest [S1]. NPV builds that fact into the decision, so a project is judged on what it is worth now rather than on its raw total cash inflow.

#### C

Intuition: NPV asks whether a project is worth more than it costs, once you account for the fact that money arriving later is worth less today.

### Capital budgeting

NPV is the sum of the discounted cash flows minus the initial investment . Each future cash flow is discounted back to today using the present value formula, $PV = \frac{FV}{(1 + r)^n}$, where $r$ is the discount rate and $n$ is the number of periods . You then add up those present values and subtract what you pay up front. A project is accepted if its NPV is greater than 0 .

### Time value of money

The reason for discounting is that money today is worth more than the same money later, because it can earn interest . So a cash flow received in year three is worth less to you now than the same amount received today, and NPV corrects for that.

Why it matters: NPV converts a stream of uncertain future payments into one number in today's money, so you can compare projects on the same footing. A positive NPV means the project earns more than the discount rate you required, which adds value. A common misconception is that NPV is just total cash inflow minus outflow; without discounting, a payment in year five would be counted as if it were worth the same as money today. Also, the discount rate choice matters a lot: a higher rate lowers every present value and can flip a decision.

### 19-ent-hinglish

> MVP aur prototype mein kya difference hai? · Hinglish learner

#### A

### MVP

Note ke hisaab se **MVP** (Minimum viable product) woh sabse chhota cheez hai jo tum real customers ke saamne rakhte ho, taaki ek **hypothesis** test ho sake aur tum kuch seekh sako. Ye "half-built product" nahi hota [S1]. Build → Measure → Learn loop mein MVP woh pehla "build" step hai jo sabse risky assumption ko test karta hai [S1].

**Prototype** ka matlab aam taur par ek model ya trial version hota hai jo idea ko dikhane ya design check karne ke liye banaya jata hai, jaise paper sketch ya clickable mockup. Prototype ka focus aksar yeh hota hai ki "kaisa dikhega aur kaam karega", jabki MVP ka focus yeh hota hai ki "kya real customers isko use karenge ya paise denge". Dono mein fark ka main point yeh hai: prototype internal feedback ke liye hota hai, MVP market se real behaviour ke liye.

**Common misconception:** log MVP ko "kam features wala poora product" samajh lete hain. Asal mein MVP ka goal product banana nahi, balki learning hai. Isliye MVP ko customers ke saamne test karna zaroori hai, warna woh sirf ek chhota prototype reh jata hai.

#### B

MVP woh **smallest version** hai jo aap real customers ke saamne rakh kar hypothesis test karte ho, aur prototype ek rough model hai jo mainly idea ya design check karne ke liye banta hai. Dono mein fark *kis cheez ko test kar rahe ho* aur *kiske saath* se hai.

MVP ka matlab hai "the smallest thing you can put in front of real customers to test a hypothesis and learn". Ye half-built product nahi hai, balki ek working cheez hoti hai jisse customer ka actual behaviour dekha ja sake. [S1]

Not in your notes. From general knowledge: prototype ek early sample hota hai jo look, feel ya basic function check karne ke liye banaya jata hai, aur aksar sirf internal team ya chhote group ke feedback ke liye hota hai.

| Aspect | MVP | Prototype |
|---|---|---|
| Main goal | Market demand aur customer behaviour test karna | Design ya feasibility check karna |
| Audience | Real customers | Mostly internal team ya chhote feedback group |
| Kya test hota hai | Value hypothesis (kya customer ye kharidega/use karega?) | Idea kaam karta hai ya nahi |
| Working? | Kaam karne wala product, minimum features ke saath | Rough, aksar partial ya fake |

Jab customer demand validate karni ho, toh MVP use karo; jab design ya technical idea pehle check karna ho, toh prototype.

#### C

**MVP** (Minimum Viable Product) ek chhota aur usable version hota hai jo real customers ke saamne rakha jaata hai, taaki hypothesis test ho aur hum kuch seekh sakein. Ye half-built product nahi hota [S1].

Not in your notes. From general knowledge: **prototype** ek rough model hota hai jo idea ka look, design ya function dikhane ke liye banaya jaata hai. Ye zaroori nahi ki market mein actual users ke liye ho.

| Basis | MVP | Prototype |
|---|---|---|
| Main goal | Real customers se validate karna ki problem aur solution kaam karta hai ya nahi | Idea ka look, feel ya technical feasibility check karna |
| Kiske liye | Actual users | Mostly team, designers, investors |
| Kaisa hota hai | Chhota lekin usable, market mein jaata hai | Rough model, kai baar kaam bhi nahi karta |
| Feedback kis cheez ka | Behaviour aur usage | Design aur feasibility |

Lean startup mein jab riskiest assumption test karna ho, tab MVP banao. Jab sirf design ya technical idea dikhana ho, tab prototype.

### 20-ent-concept

> What is product-market fit?

#### A

Product-market fit is the point where a product satisfies a strong, real demand in a market, so that customers want it and keep using it. Your note does not define it, so the explanation below is from general knowledge.

Not in your notes. From general knowledge:

**Product-market fit** means your product solves a problem that enough of the right customers care about, and they would be disappointed if it disappeared. In lean startup terms, it is the signal that tells you to stop testing and start scaling.

The idea links to your MVP and learning loop. Each Build → Measure → Learn cycle with an MVP shows whether customers actually want what you are building, and a pivot is what you do when they do not.

- **Signs of fit:** customers return without prompting, refer others, and pay willingly.
- **Signs of no fit:** interview answers are polite but vague, and usage drops after launch.

A common mistake is treating early sign-ups as fit. Sign-ups show interest; repeated use and payment show fit.

#### B

Not in your notes. From general knowledge: **Product-market fit** is the point where a product satisfies a strong demand in a market. Customers want it enough that they keep using it, buy it again, and recommend it to others.

Think of it as the product 'pulling' customers in, rather than the team pushing it at them. Early on you might have sign-ups, but fit shows up as retention, repeat use and word of mouth.

**Example:** A note-taking app where people open it every day and tell friends about it has a stronger signal of fit than one with thousands of one-time downloads that users drop after a week.

One common test is to ask users how they would feel if they could no longer use the product. If a large share (often cited as around 40% or more) say "very disappointed", that suggests fit.

**Common mistake:** Treating initial interest or sign-ups as fit. Those can come from curiosity, so check whether people stay and return.

In lean startup terms, you reach fit by testing with an MVP and learning from customers. If the evidence says fit is missing, that is when you consider a pivot.

#### C

Intuition: product-market fit is the point where your product is so well matched to a market that customers want it and would be upset to lose it. Before that point, you are pushing a product at people; after it, people pull the product toward them.

Precisely, product-market fit means a product satisfies a strong demand in a market, and the customers who buy it keep using it and recommend it. It is usually judged by signs such as steady retention, word-of-mouth growth, and customers who would be disappointed if the product disappeared. Marc Andreessen popularised this way of describing it.

The note does not define this term. It does describe the tools a lean startup uses to look for it: the MVP tests a hypothesis with real customers, customer interviews reveal what problems cost people, and a pivot changes one part of the strategy when learning shows the current one is not working.

### MVP

The note describes an MVP as the smallest thing you can put in front of real customers to test a hypothesis and learn, not a half-built product. This is how a team gets evidence about fit: it shows real people something small and watches what they do.

### Pivot

A pivot is a structured change of one part of the strategy (customer, problem, channel) based on what you learned. If the evidence shows weak fit, a pivot changes one of those parts rather than abandoning everything.


## Key

- 01-os-concept: A = v1, B = v2-medium, C = v2-low
- 02-os-process: A = v2-medium, B = v1, C = v2-low
- 03-os-compare: A = v2-low, B = v1, C = v2-medium
- 04-os-in-notes: A = v1, B = v2-low, C = v2-medium
- 05-os-exam5: A = v1, B = v2-medium, C = v2-low
- 06-os-numerical: A = v2-low, B = v2-medium, C = v1
- 07-dsa-process-code: A = v2-medium, B = v1, C = v2-low
- 08-dsa-concept: A = v2-medium, B = v2-low, C = v1
- 09-dsa-in-notes: A = v1, B = v2-low, C = v2-medium
- 10-dsa-exam10: A = v1, B = v2-medium, C = v2-low
- 11-cn-compare: A = v2-medium, B = v2-low, C = v1
- 12-cn-process: A = v2-low, B = v2-medium, C = v1
- 13-cn-not-in-notes: A = v2-low, B = v2-medium, C = v1
- 14-dl-concept: A = v1, B = v2-low, C = v2-medium
- 15-dl-numerical: A = v2-low, B = v2-medium, C = v1
- 16-dl-hinglish: A = v2-medium, B = v2-low, C = v1
- 17-fin-numerical: A = v2-low, B = v1, C = v2-medium
- 18-fin-concept: A = v2-medium, B = v2-low, C = v1
- 19-ent-hinglish: A = v1, B = v2-low, C = v2-medium
- 20-ent-concept: A = v2-low, B = v2-medium, C = v1
