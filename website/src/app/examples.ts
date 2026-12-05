// Example programs. Every one is verified against the real interpreter by tests/examples.ts (npm run test:examples):
// each must run to completion (or fail with the declared diagnostic) and give the same output natively and in Pyodide.
// Only behaviour that works today is shown; builtins that are registered but not implemented yet are deliberately not used.
export interface Example {
  id: string
  title: string
  /** File name given to the document when the example is loaded. */
  file: string
  source: string
  /** Text for standard input, one line per input() call. */
  stdin?: string
  /** Set when the program is meant to end with this Burrito diagnostic code. */
  expectDiagnostic?: string
}

export const examples: readonly Example[] = [
  {
    id: "hello",
    title: "Hello, Burrito",
    file: "hello.brt",
    source: `// Hello, Burrito

println("Hello, Burrito!")

// Arithmetic follows the usual precedence
total = 2 + 3 * 4
println("2 + 3 * 4 =", total)
println("(2 + 3) * 4 =", (2 + 3) * 4)
println("10 / 4 =", 10 / 4)

// Text joins with +
name = "world"
println("Hello, " + name + "!")
`,
  },
  {
    id: "quantified",
    title: "Quantified comparisons",
    file: "quantified.brt",
    source: `// any(...) and all(...) let a comparison say what you mean:
// "is any price above 10?" reads exactly like that.

prices = [12, 5, 3, 9, 6]

if any(prices) > 10:
    println("Some price is above 10.")

if all(prices) <= 15:
    println("Every price is 15 or less.")

if all(prices) > 3:
    println("Every price is above 3.")
else:
    println("Not every price is above 3.")

// They also work on plain values
if any(1, 5, 9) > 8:
    println("At least one of 1, 5 and 9 is above 8.")
`,
  },
  {
    id: "grocery",
    title: "Grocery assistant",
    file: "grocery.brt",
    source: `// Burrito Grocery Assistant

budget = 30

items = ["chicken", "potatoes", "onions", "oil", "milk"]
prices = [12, 5, 3, 9, 6]

essentials = ["chicken", "potatoes", "onions"]

// 1. Check whether the basket is empty
if isempty(items):
    println("Your basket is empty.")

// 2. Check whether all essential ingredients are included
if contains(items, essentials):
    println("All essential ingredients are included.")

// 3. Check for expensive items
if any(prices) > 10:
    println("Some items cost more than $10.")

// 4. Check whether every item is reasonably priced
if all(prices) <= 15:
    println("Every item costs $15 or less.")

// 5. Calculate the total
total = 0

for price in prices:
    total = total + price

println("Total:", total)

// 6. Check the budget
if total > budget:
    println("Over budget!")
else:
    println("Within budget!")
`,
  },
  {
    id: "collections",
    title: "Collections",
    file: "collections.brt",
    source: `// Lists, and functions that work on them

basket = ["chicken", "potatoes", "onions"]
println("basket:", basket)
println("number of items:", length(basket))

push(basket, "milk")
println("after push:", basket)

if contains(basket, "milk"):
    println("The basket contains milk.")

// contains also finds a run of items, in order
if contains(basket, ["potatoes", "onions"]):
    println("It contains potatoes followed by onions.")

if isempty([]):
    println("An empty list is empty.")

// items() pairs each element with its position
println(items(basket))
`,
  },
  {
    id: "conditions",
    title: "Conditions and truthiness",
    file: "conditions.brt",
    source: `// if / else, and what counts as true.
// Empty collections and 0 are false; everything else with content is true.

nothing = []
some = [1, 2]

if nothing:
    println("nothing has items")
else:
    println("nothing is empty")

if some:
    println("some has items")

if 0:
    println("0 is true")
else:
    println("0 is false")

// Conditions nest by indentation
score = 72
if score >= 90:
    println("Grade A")
else:
    if score >= 70:
        println("Grade B")
    else:
        println("Grade C")
`,
  },
  {
    id: "iteration",
    title: "Iteration",
    file: "iteration.brt",
    source: `// for loops walk through a list

numbers = [4, 8, 15, 16, 23, 42]
total = 0
for n in numbers:
    total = total + n
println("sum:", total)

// Build a new list as you go
squares = []
for n in [1, 2, 3, 4, 5]:
    push(squares, n * n)
println("squares:", squares)

// Loops nest, one level of indentation per loop
for row in [1, 2, 3]:
    for column in [1, 2, 3]:
        println(row, "x", column, "=", row * column)
`,
  },
  {
    id: "graphemes",
    title: "Text is what you see",
    file: "graphemes.brt",
    source: `// Burrito counts characters the way you see them (grapheme clusters),
// not bytes or code points.

family = "👨‍👩‍👧‍👦"
println("a family emoji has length", length(family))

flags = "🇯🇵🇫🇷🇺🇸"
println("three flags have length", length(flags))
println("the French flag is at position", find(flags, "🇫🇷"))

wave = "👋🏽"
println("a waving hand with a skin tone has length", length(wave))

mixed = "a👍🏽b👍🏽"
println("mixed text has length", length(mixed))
println("it contains the thumbs-up", count(mixed, "👍🏽"), "times")

println(split("red,green,blue", ","))
`,
  },
  {
    id: "input",
    title: "Standard input",
    file: "input.brt",
    stdin: "Ada\nfirst extra line\nsecond extra line",
    source: `// input() reads from the "Standard input" box below the output.
// Each call reads the next line.

println("What is your name?")
name = input()
println("Hello, " + name + "!")

// Read everything that is left, as a list of lines
rest = input("multiple", "all", "list")
println(length(rest), "more lines:", rest)
`,
  },
  {
    id: "diagnostics",
    title: "A diagnostic",
    file: "diagnostics.brt",
    expectDiagnostic: "E3001",
    source: `// This program has a typo on purpose.
// Run it: Burrito reports what went wrong and where, and the
// location in the output jumps to the problem in the editor.

greeting = "hello"
println(greeting)
println(greetng + "!")
`,
  },
]

export const findExample = (id: string | null | undefined): Example | undefined => (id ? examples.find((e) => e.id === id) : undefined)
export const startingExample: Example = examples.find((e) => e.id === "grocery")!
