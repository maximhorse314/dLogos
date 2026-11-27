# 📦 Component Migration Guide

## 🎯 Simple Rules: Where Components Go

```
┌─────────────────────────────────────────┐
│  Atom = 1 thing (Button, Icon, Text)    │
│  ↓                                      │
│  Molecule = 2-5 atoms (Comment, Badge)  │
│  ↓                                      │
│  Organism = Complex section (Card)     │
└─────────────────────────────────────────┘
```

---

## ✅ **Step 1: Ask 3 Simple Questions**

### **Question 1: Is it a single-purpose UI element?**
- ✅ Single button? → **Atom**
- ✅ Single tag/badge? → **Atom** (even if uses Text inside)
- ✅ Single icon? → **Atom**
- ✅ Single text? → **Atom**

**Example:**
```tsx
// ✅ Atom (single purpose, may use other atoms internally)
<Button>Click me</Button>
<Tag label="New" />  {/* Uses Text inside, but single purpose */}
<Icon variant="star" />
<Text>Hello</Text>
```

### **Question 2: Does it combine a FEW simple things?**
- ✅ Button + Icon? → **Molecule**
- ✅ Avatar + Text + Icon? → **Molecule**
- ✅ Multiple Tags together? → **Molecule**

**Example:**
```tsx
// ✅ Molecule
<Comment avatar={...} text={...} />
<TagGroup tags={[...]} />
```

### **Question 3: Is it a COMPLEX section?**
- ✅ Card with multiple parts + logic? → **Organism**
- ✅ Navigation bar? → **Organism**
- ✅ Banner with many sections? → **Organism**

**Example:**
```tsx
// ✅ Organism
<SpeakerCard title={...} avatar={...} stats={...} />
<Navbar />
<Banner />
```

---

## 🗂️ **Where Files Should Live**

```
components/ui/
├── atoms/          ← 1 simple thing
│   ├── button/
│   ├── icon/
│   └── text/
│
├── molecules/      ← 2-5 things combined
│   ├── comment/
│   └── tag-group/
│
└── organisms/      ← Complex sections
    ├── cards/
    ├── banners/
    └── navbar/
```

---

## 🚀 **Migration Steps (5 Minutes)**

### **Step 1: Check What You Have**
```bash
# Look at your component
cat components/YourComponent.tsx
```

### **Step 2: Decide Where It Goes**
Use the 3 questions above ⬆️

### **Step 3: Move the Files**
```bash
# Create folder (if needed)
mkdir -p components/ui/[atoms|molecules|organisms]/your-component

# Move files
git mv components/YourComponent.tsx components/ui/atoms/your-component/YourComponent.tsx
git mv components/YourComponent.stories.tsx components/ui/atoms/your-component/YourComponent.stories.tsx
```

### **Step 4: Update Imports**
```bash
# Find all files using it
rg "YourComponent" -t tsx

# Update imports in those files:
# OLD: import { YourComponent } from "@/components/YourComponent"
# NEW: import { YourComponent } from "@/components/ui/atoms/your-component/YourComponent"
```

### **Step 5: Update Storybook Title**
```tsx
// In YourComponent.stories.tsx
export default {
  title: "Atoms/YourComponent",  // ← Match the folder level
  // ...
};
```

---

## 📋 **Quick Checklist**

Before migrating, check:
- [ ] Component works correctly
- [ ] Has Storybook story file
- [ ] All imports are clear

After migrating, check:
- [ ] Files moved to correct folder
- [ ] Imports updated everywhere
- [ ] Storybook title updated
- [ ] Build passes (`npm run build`)
- [ ] Storybook works (`npm run storybook`)

---

## 🎯 **Priority: Components to Migrate**

### **✅ Already Migrated (Complete)**

#### **1. AvatarGroup** ✅
```
✅ Current: components/ui/molecules/avatar-group/AvatarGroup.tsx
Status: CORRECTLY PLACED
```

#### **2. CommentList** ✅
```
✅ Current: components/ui/molecules/comment-list/CommentList.tsx
Status: CORRECTLY PLACED
```

---

### **🔴 High Priority (Do Next)**

#### **3. FavoriteButton**
```
Current: components/FavoriteButton.tsx
Move to:  components/ui/molecules/favorite-button/FavoriteButton.tsx

Why: Button + Icon → Molecule
```

#### **4. PodcastCard**
```
Current: components/PodcastCard.tsx
Move to:  components/ui/organisms/cards/podcast-card/PodcastCard.tsx

Why: Complex card like SpeakerCard → Organism
```

---

## 💡 **Common Patterns to Follow**

### **Pattern 1: Use Existing Atoms**
```tsx
// ❌ Bad: Creating new button
<button className="btn">Click</button>

// ✅ Good: Use existing Button atom
import { Button } from "@/components/ui/atoms/button";
<Button>Click</Button>
```

### **Pattern 2: Extract Repeated Code**
```tsx
// ❌ Bad: Repeated in 5 places
<div className="user-badge">
  <img src={avatar} />
  <span>{name}</span>
</div>

// ✅ Good: Extract to molecule
<UserBadge avatar={avatar} name={name} />
```

### **Pattern 3: Make Components Flexible**
```tsx
// ❌ Bad: Only accepts one thing
<Hero carousel={...} />

// ✅ Good: Accepts anything
<Hero title="...">
  <Carousel />  {/* or Image or Video or anything */}
</Hero>
```

---

## 📁 **File Structure Example**

### **Atom Example:**
```
components/ui/atoms/button/
├── Button.tsx
├── Button.stories.tsx
└── index.ts
```

### **Molecule Example:**
```
components/ui/molecules/comment/
├── Comment.tsx
├── Comment.stories.tsx
└── index.ts
```

### **Organism Example:**
```
components/ui/organisms/cards/speaker-card/
├── SpeakerCard.tsx
├── SpeakerCard.stories.tsx
├── SpeakerCard.types.ts
└── variants/
    ├── SpeakerCardHero.tsx
    └── SpeakerCardHero.stories.tsx
```

---

## 🎨 **Real Examples from Our Codebase**

### ✅ **Good Examples (Follow These)**

**Atom:**
- `components/ui/atoms/button/Button.tsx`
- `components/ui/atoms/typography/Text.tsx`
- `components/ui/atoms/tag/Tag.tsx`

**Molecule:**
- `components/ui/molecules/comment/Comment.tsx`
- `components/ui/molecules/tag-group/TagGroup.tsx`
- `components/ui/molecules/avatar-group/AvatarGroup.tsx` ✅
- `components/ui/molecules/comment-list/CommentList.tsx` ✅

**Organism:**
- `components/ui/organisms/cards/speaker-card/SpeakerCard.tsx`
- `components/ui/organisms/banners/how-it-works/HowItWorksBanner.tsx`

---

## ⚡ **Quick Reference Table**

| Component Type | Location | Example | Notes |
|----------------|----------|---------|-------|
| **Single-purpose element** | `atoms/` | Button, Icon, Text, Tag | May use other atoms for composition |
| **2-5 distinct parts** | `molecules/` | Comment, BadgeGroup | Combines atoms for functionality |
| **Complex section** | `organisms/` | Card, Banner, Navbar | Has logic and multiple molecules |
| **Page layout** | `layouts/` | LandingLayout | Structure only |
| **Specific page** | `pages/` or `pages/` (Next.js) | LandingPage | Has data fetching |

---

## 🚨 **Common Mistakes to Avoid**

### **❌ Mistake 1: Confusing Atom with Molecule**
```tsx
// ✅ Good: Atom can use other atoms for composition
// Tag is an atom (single purpose: display label)
const Tag = ({ label }) => (
  <div className="badge">
    <Text>{label}</Text>  {/* ✅ OK: Using atom for composition */}
  </div>
);

// ❌ Bad: This is a molecule (combines multiple distinct parts)
const Comment = () => (
  <Avatar />  {/* Part 1: User */}
  <Text />   {/* Part 2: Message */}
  <Icon />   {/* Part 3: Action */}
  {/* This combines 3 distinct atoms for a functional purpose → Molecule */}
);
```

**Key Difference:**
- **Atom** = Single purpose, may use atoms for composition (like Tag using Text)
- **Molecule** = Combines multiple atoms for a functional purpose (like Comment)

### **❌ Mistake 2: Business logic in atom**
```tsx
// ❌ Bad: Atom has business logic
const Button = ({ onClick }) => {
  const handleClick = async () => {
    await api.save();  {/* ❌ Don't do this */}
  };
};

// ✅ Good: Atom is simple, logic in organism/page
const Button = ({ onClick }) => <button onClick={onClick}>Click</button>;
```

### **❌ Mistake 3: Wrong Storybook title**
```tsx
// ❌ Bad: Title doesn't match location
// File: molecules/comment/Comment.stories.tsx
title: "Atoms/Comment"  {/* ❌ Wrong level */}

// ✅ Good: Title matches location
title: "Molecules/Comment"  {/* ✅ Correct */}
```

---

## 📝 **Migration Template**

Copy this template for each component:

```markdown
## Component: [ComponentName]

### Current Location
- `components/[path]/ComponentName.tsx`

### Target Location
- `components/ui/[atoms|molecules|organisms]/component-name/ComponentName.tsx`

### Reason
- [ ] Single element → Atom
- [ ] 2-5 atoms → Molecule  
- [ ] Complex section → Organism

### Steps
1. [ ] Move files
2. [ ] Update imports
3. [ ] Update Storybook title
4. [ ] Test build
5. [ ] Test Storybook

### Files to Update
- [ ] File 1
- [ ] File 2
- [ ] ...
```

---

## ✅ **Success Checklist**

After migration:
- [ ] Component in correct folder
- [ ] All imports updated
- [ ] Storybook title correct
- [ ] Build passes: `npm run build`
- [ ] Storybook works: `npm run storybook`
- [ ] No errors in console

---

## 🆘 **Need Help?**

**Still unsure where it goes?**
1. Check similar components already migrated
2. Ask yourself the 3 questions at the top
3. When in doubt, start as molecule (easy to move later)

**Example comparison:**
- Similar to `Button`? → Atom
- Similar to `Comment`? → Molecule
- Similar to `SpeakerCard`? → Organism

---

## 📚 **References**

- Full rules: `.cursor/rules/component-organization.mdc`
- Storybook guide: `.cursor/rules/storybook.mdc`
- Frontend docs: `docs/archive/legacy/FRONTEND.md`

---

**Remember:** Start simple, migrate one at a time, and test after each move! 🚀

