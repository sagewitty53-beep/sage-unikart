import React, { useEffect, useMemo, useState } from "react";
import { auth, db } from "./firebase";
import {
  createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut,
  onAuthStateChanged, updateProfile, sendEmailVerification,
  sendPasswordResetEmail, reload
} from "firebase/auth";
import {
  collection, addDoc, getDocs, setDoc, doc, query, orderBy,
  updateDoc, deleteDoc, getDoc
} from "firebase/firestore";
import "./App.css";

const CATEGORIES = ["All", "Electronics", "Books", "Fashion", "Hostel Items", "Food/Groceries", "Others"];
const ADMIN_EMAIL = "sagewitty53@gmail.com";
const CLOUDINARY_URL = "https://api.cloudinary.com/v1_1/domjyslu0/image/upload";
const CLOUDINARY_PRESET = "unikart_upload";

function App() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [matricNumber, setMatricNumber] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [view, setView] = useState("home");

  const [items, setItems] = useState([]);
  const [adminUsers, setAdminUsers] = useState([]);
  const [itemName, setItemName] = useState("");
  const [itemPrice, setItemPrice] = useState("");
  const [itemCategory, setItemCategory] = useState("Electronics");
  const [itemDescription, setItemDescription] = useState("");
  const [itemImage, setItemImage] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [showWishlistOnly, setShowWishlistOnly] = useState(false);
  const [selectedImage, setSelectedImage] = useState(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notice, setNotice] = useState("");

  const [wishlist, setWishlist] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("uniKart_wishlist") || "[]");
    } catch {
      return [];
    }
  });

  const isAdmin = user?.email === ADMIN_EMAIL;

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, currentUser => {
      setUser(currentUser);
      setAuthLoading(false);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    localStorage.setItem("uniKart_wishlist", JSON.stringify(wishlist));
  }, [wishlist]);

  useEffect(() => {
    if (!user || !user.emailVerified) return;
    fetchItems();
    if (isAdmin) fetchAdminData();
  }, [user, view]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  const fetchItems = async () => {
    try {
      const q = query(collection(db, "items"), orderBy("createdAt", "desc"));
      const snapshot = await getDocs(q);
      setItems(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
    } catch (error) {
      console.error("Error fetching marketplace items:", error);
      setNotice("Could not load listings. Please refresh and try again.");
    }
  };

  const fetchAdminData = async () => {
    if (!isAdmin) return;
    try {
      const snapshot = await getDocs(collection(db, "users"));
      setAdminUsers(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
    } catch (error) {
      console.error("Admin data error:", error);
    }
  };

  const filteredItems = useMemo(() => items.filter(item => {
    const name = (item.name || "").toLowerCase();
    const description = (item.description || "").toLowerCase();
    const term = searchQuery.toLowerCase().trim();
    return (!term || name.includes(term) || description.includes(term)) &&
      (selectedCategory === "All" || item.category === selectedCategory) &&
      (!showWishlistOnly || wishlist.includes(item.id));
  }), [items, searchQuery, selectedCategory, showWishlistOnly, wishlist]);

  const handleSignUp = async event => {
    event.preventDefault();
    if (!fullName.trim() || !email.trim() || !password || !matricNumber.trim() || !whatsappNumber.trim()) {
      setNotice("Please complete every registration field.");
      return;
    }
    let phone = whatsappNumber.trim().replace(/\s+/g, "");
    if (phone.startsWith("0")) phone = "234" + phone.slice(1);
    try {
      const result = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(result.user, { displayName: fullName.trim() });
      await setDoc(doc(db, "users", result.user.uid), {
        uid: result.user.uid, name: fullName.trim(), email: email.trim(),
        matricNumber: matricNumber.trim(), whatsapp: phone
      });
      await sendEmailVerification(result.user, {
        url: "https://sage-unikart.vercel.app",
        handleCodeInApp: false
      });
      setNotice("Account created. Check your email to verify your account.");
    } catch (error) {
      setNotice(error.message);
    }
  };

  const handleSignIn = async event => {
    event.preventDefault();
    if (!email.trim() || !password) {
      setNotice("Enter your email and password.");
      return;
    }
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (error) {
      setNotice(error.message);
    }
  };

  const handlePasswordReset = async () => {
    if (!email.trim()) return setNotice("Enter your email address first.");
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setNotice("Password reset email sent. Check your inbox and Spam folder.");
    } catch (error) {
      setNotice(error.message);
    }
  };

  const checkEmailVerification = async () => {
    if (!auth.currentUser) return;
    try {
      await reload(auth.currentUser);
      if (auth.currentUser.emailVerified) {
        setUser({ ...auth.currentUser });
        setNotice("Email verified. Welcome to Sage UniKart!");
      } else {
        setNotice("Your email is not verified yet. Check your inbox.");
      }
    } catch (error) {
      setNotice(error.message);
    }
  };

  const resendVerification = async () => {
    try {
      await sendEmailVerification(auth.currentUser);
      setNotice("Verification email sent again.");
    } catch (error) {
      setNotice(error.message);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setView("home");
    setMobileMenuOpen(false);
  };

  const addItem = async event => {
    event?.preventDefault();
    if (!itemName.trim() || !itemPrice || Number(itemPrice) <= 0 || !itemDescription.trim() || !itemImage) {
      setNotice("Enter the product details and choose an image.");
      return;
    }
    setUploading(true);
    try {
      const userSnapshot = await getDoc(doc(db, "users", user.uid));
      const userData = userSnapshot.exists() ? userSnapshot.data() : {};
      const formData = new FormData();
      formData.append("file", itemImage);
      formData.append("upload_preset", CLOUDINARY_PRESET);
      const response = await fetch(CLOUDINARY_URL, { method: "POST", body: formData });
      const cloudData = await response.json();
      if (!response.ok || !cloudData.secure_url) {
        throw new Error(cloudData.error?.message || "Image upload failed.");
      }
      const sellerPhone = isAdmin
        ? "2349035861907"
        : (userData.whatsapp || (whatsappNumber.startsWith("0") ? "234" + whatsappNumber.slice(1) : whatsappNumber));
      await addDoc(collection(db, "items"), {
        name: itemName.trim(), price: Number(itemPrice), category: itemCategory,
        description: itemDescription.trim(), imageUrl: cloudData.secure_url,
        sellerUid: user.uid, sellerEmail: user.email, sellerPhone,
        isSold: false, createdAt: new Date().toISOString()
      });
      setItemName(""); setItemPrice(""); setItemDescription(""); setItemImage(null);
      const fileInput = document.getElementById("product-image");
      if (fileInput) fileInput.value = "";
      await fetchItems();
      setNotice("Your product is now listed!");
    } catch (error) {
      setNotice(error.message);
    } finally {
      setUploading(false);
    }
  };

  const toggleSoldStatus = async (itemId, currentStatus) => {
    try {
      await updateDoc(doc(db, "items", itemId), { isSold: !currentStatus });
      await fetchItems();
    } catch (error) {
      setNotice("Could not update listing: " + error.message);
    }
  };

  const deleteListing = async itemId => {
    if (!window.confirm("Delete this product listing?")) return;
    try {
      await deleteDoc(doc(db, "items", itemId));
      await fetchItems();
      setNotice("Listing deleted.");
    } catch (error) {
      setNotice("Could not delete listing: " + error.message);
    }
  };

  const deleteUserRecord = async (userId, userFullName) => {
    if (!isAdmin) return setNotice("Admin access only.");
    if (!window.confirm(`Permanently terminate ${userFullName}'s account? This cannot be undone.`)) return;
    try {
      const idToken = await user.getIdToken();
      const response = await fetch("/api/terminate-user", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({ userId })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Account termination failed.");
      setNotice("User account terminated.");
      await fetchAdminData();
    } catch (error) {
      setNotice("Termination failed: " + error.message);
    }
  };

  const toggleWishlist = id => {
    setWishlist(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
  };

  if (authLoading) {
    return <div className="loading-screen"><div className="brand-mark">S</div><span>Preparing your campus marketplace…</span></div>;
  }

  if (!user) {
    return (
      <main className="auth-shell">
        <div className="auth-decoration auth-decoration-one" />
        <div className="auth-decoration auth-decoration-two" />
        <section className="auth-card">
          <div className="brand-lockup"><div className="brand-mark">S</div><span>sage<span className="brand-light">uniKart</span></span></div>
          <div className="eyebrow">CAMPUS COMMERCE, REIMAGINED</div>
          <h1>{isSignUp ? "Create your campus profile." : "Your campus marketplace."}</h1>
          <p className="auth-subtitle">Discover useful finds, sell what you no longer need, and connect with your campus community.</p>
          <form onSubmit={isSignUp ? handleSignUp : handleSignIn} className="auth-form">
            {isSignUp && <>
              <label>Full name<input value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Your full name" /></label>
              <label>Matric number<input value={matricNumber} onChange={e => setMatricNumber(e.target.value)} placeholder="Your matric number" /></label>
              <label>WhatsApp number<input value={whatsappNumber} onChange={e => setWhatsappNumber(e.target.value)} placeholder="080…" inputMode="tel" /></label>
            </>}
            <label>Student email<input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@school.edu" /></label>
            <label>Password<input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Enter your password" /></label>
            <button className="button button-primary button-full" type="submit">{isSignUp ? "Create account" : "Sign in"} <span>→</span></button>
          </form>
          {!isSignUp && <button className="text-button reset-button" onClick={handlePasswordReset}>Forgot password?</button>}
          <div className="auth-switch">{isSignUp ? "Already have an account?" : "New to Sage UniKart?"} <button onClick={() => setIsSignUp(!isSignUp)}>{isSignUp ? "Sign in" : "Create an account"}</button></div>
          <div className="auth-footnote"><span className="secure-dot" /> Built for safer campus trading</div>
        </section>
        {notice && <div className="toast">{notice}</div>}
      </main>
    );
  }

  if (!user.emailVerified) {
    return (
      <main className="auth-shell">
        <section className="auth-card verification-card">
          <div className="brand-mark large-mark">✉</div>
          <div className="eyebrow">ONE QUICK STEP</div>
          <h1>Verify your email.</h1>
          <p className="auth-subtitle">We sent a verification link to <strong>{user.email}</strong>. Verify your address to unlock the marketplace.</p>
          <button className="button button-primary button-full" onClick={checkEmailVerification}>I've verified my email</button>
          <button className="button button-secondary button-full" onClick={resendVerification}>Resend verification email</button>
          <button className="text-button" onClick={handleSignOut}>Sign out</button>
        </section>
        {notice && <div className="toast">{notice}</div>}
      </main>
    );
  }

  const firstName = user.displayName?.trim().split(" ")[0] || "there";

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand-lockup" href="#top" onClick={() => setView("home")}><div className="brand-mark">S</div><span>sage<span className="brand-light">uniKart</span></span></a>
        <nav className={`desktop-nav ${mobileMenuOpen ? "nav-open" : ""}`}>
          <button className={view === "home" ? "nav-link active" : "nav-link"} onClick={() => { setView("home"); setMobileMenuOpen(false); }}>Marketplace</button>
          <button className={view === "about" ? "nav-link active" : "nav-link"} onClick={() => { setView("about"); setMobileMenuOpen(false); }}>About</button>
          {isAdmin && <button className={view === "admin" ? "nav-link active" : "nav-link"} onClick={() => { setView("admin"); setMobileMenuOpen(false); }}>Admin</button>}
        </nav>
        <div className="topbar-right"><div className="user-chip"><span className="avatar">{firstName.charAt(0).toUpperCase()}</span><span className="user-name">Hi, {firstName}</span></div><button className="signout-button" onClick={handleSignOut}>Sign out</button><button className="menu-toggle" onClick={() => setMobileMenuOpen(!mobileMenuOpen)} aria-label="Toggle menu">☰</button></div>
      </header>

      <main className="main-content" id="top">
        {view === "admin" && isAdmin ? (
          <section className="page-section">
            <div className="page-heading"><div><div className="eyebrow">SYSTEM MANAGEMENT</div><h1>Admin command centre</h1><p>Monitor marketplace activity and manage campus accounts.</p></div><span className="admin-badge">ADMIN ACCESS</span></div>
            <div className="stats-grid"><div className="stat-card"><span>Total listings</span><strong>{items.length}</strong></div><div className="stat-card"><span>Registered profiles</span><strong>{adminUsers.length}</strong></div><div className="stat-card"><span>Saved listings</span><strong>{wishlist.length}</strong></div></div>
            <div className="panel"><div className="panel-heading"><div><div className="eyebrow">USER DIRECTORY</div><h2>Registered campus users</h2></div><span className="count-pill">{adminUsers.length} profiles</span></div>
              {adminUsers.length === 0 ? <div className="empty-state">No user records found.</div> : <div className="user-table">{adminUsers.map(u => <div className="user-row" key={u.id}><div className="avatar">{(u.name || "?").charAt(0).toUpperCase()}</div><div className="user-row-info"><strong>{u.name || "Unnamed user"}</strong><span>{u.email} · {u.matricNumber}</span><small>WhatsApp: +{u.whatsapp}</small></div><button className="button button-danger button-small" onClick={() => deleteUserRecord(u.id, u.name)}>Terminate</button></div>)}</div>}
            </div>
          </section>
        ) : view === "about" ? (
          <section className="page-section about-page"><div className="eyebrow">OUR COMMUNITY</div><h1>Campus commerce,<br /><span className="gradient-text">made more connected.</span></h1><p className="about-lead">Sage UniKart is a student marketplace designed to make buying and selling within the campus community simpler and more accessible.</p><div className="safety-panel"><div className="safety-icon">✦</div><div><h2>Trade smart. Meet safe.</h2><ul><li>Arrange meetings in well-lit, public campus locations.</li><li>Inspect an item carefully before making payment.</li><li>Avoid advance deposits or sending delivery money to unknown sellers.</li><li>Keep conversations and agreements clear with the seller.</li></ul></div></div></section>
        ) : (
          <>
            <section className="hero-section">
              <div className="hero-copy"><div className="eyebrow"><span className="live-dot" /> YOUR CAMPUS. YOUR MARKETPLACE.</div><h1>Find it. Sell it.<br /><span className="gradient-text">Make campus life easier.</span></h1><p>Discover student essentials, find great deals, and give your pre-loved items a new home.</p><div className="hero-actions"><button className="button button-primary" onClick={() => document.getElementById("marketplace")?.scrollIntoView({ behavior: "smooth" })}>Explore marketplace <span>↘</span></button><span className="hero-note">A smarter way to trade on campus.</span></div></div>
              <div className="hero-art"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="hero-product product-one">🎧</div><div className="hero-product product-two">📚</div><div className="hero-product product-three">👟</div><div className="hero-center"><span>SK</span><small>CAMPUS<br />MARKET</small></div><div className="floating-tag">Discover something good <span>✦</span></div></div>
            </section>
            <section className="quick-stats"><div><strong>{items.length}</strong><span>Marketplace listings</span></div><div><strong>{CATEGORIES.length - 1}</strong><span>Shopping categories</span></div><div><strong>24/7</strong><span>Browse anytime</span></div></section>
            <section className="market-section" id="marketplace">
              <div className="section-heading"><div><div className="eyebrow">THE CAMPUS MARKET</div><h2>Explore the marketplace</h2><p>Good finds are closer than you think.</p></div><button className="wishlist-toggle" onClick={() => setShowWishlistOnly(!showWishlistOnly)}>{showWishlistOnly ? "♥ Saved items" : "♡ Wishlist"} <span>{wishlist.length}</span></button></div>
              <div className="market-toolbar"><div className="search-box"><span>⌕</span><input value={searchQuery} onChange={e => setSearchQuery(e.target.value)} placeholder="Search products, books, electronics…" /><kbd>⌕</kbd></div><div className="category-list">{CATEGORIES.map(cat => <button key={cat} onClick={() => setSelectedCategory(cat)} className={selectedCategory === cat ? "category-chip selected" : "category-chip"}>{cat}</button>)}</div></div>
              <div className="results-line"><span>{showWishlistOnly ? "Your saved items" : selectedCategory === "All" ? "Recently listed" : selectedCategory}</span><span>{filteredItems.length} {filteredItems.length === 1 ? "item" : "items"} found</span></div>
              {filteredItems.length === 0 ? <div className="empty-state"><div className="empty-icon">⌕</div><h3>No listings found</h3><p>Try another search or category, or check back later for new finds.</p></div> : <div className="product-grid">{filteredItems.map(item => {
                const isOwner = user.uid === item.sellerUid;
                const isSaved = wishlist.includes(item.id);
                return <article className={`product-card ${item.isSold ? "sold-card" : ""}`} key={item.id}>
                  <div className="product-image-wrap"><img src={item.imageUrl} alt={item.name} onClick={() => setSelectedImage(item.imageUrl)} loading="lazy" /><span className="product-category">{item.category || "General"}</span><button className={`save-button ${isSaved ? "saved" : ""}`} onClick={() => toggleWishlist(item.id)} aria-label="Toggle wishlist">{isSaved ? "♥" : "♡"}</button>{item.isSold && <div className="sold-overlay">SOLD</div>}</div>
                  <div className="product-info"><div className="product-title-row"><h3>{item.name}</h3><strong>₦{Number(item.price || 0).toLocaleString("en-NG")}</strong></div><p className="product-description">{item.description}</p><div className="product-footer"><span className="seller-label">By {item.sellerEmail || "Campus seller"}</span>{isOwner || isAdmin ? <div className="owner-actions">{isOwner && <button className="button button-small button-muted" onClick={() => toggleSoldStatus(item.id, item.isSold)}>{item.isSold ? "Relist" : "Mark sold"}</button>}<button className="button button-small button-danger" onClick={() => deleteListing(item.id)}>Delete</button></div> : !item.isSold && <a className="button button-whatsapp button-small" href={`https://wa.me/${item.sellerPhone}?text=${encodeURIComponent(`Hello! I am interested in "${item.name}"`)}`} target="_blank" rel="noopener noreferrer">WhatsApp seller ↗</a>}</div></div>
                </article>;
              })}</div>}
            </section>
            <section className="sell-section"><div className="sell-intro"><div className="eyebrow">HAVE SOMETHING TO SELL?</div><h2>Turn unused into <span className="gradient-text">useful.</span></h2><p>List an item for your campus community. Add clear details and a good photo to help buyers find it.</p><div className="sell-perk">✦ &nbsp;Simple listing · Direct seller contact</div></div>
              <form className="sell-form" onSubmit={addItem}><div className="form-heading"><div><span className="eyebrow">NEW LISTING</span><h3>List your item</h3></div><span className="step-number">01 / 01</span></div>
                <label>Item name<input value={itemName} onChange={e => setItemName(e.target.value)} placeholder="e.g. Scientific calculator" /></label>
                <div className="form-two-col"><label>Price (₦)<input type="number" min="1" value={itemPrice} onChange={e => setItemPrice(e.target.value)} placeholder="e.g. 15000" /></label><label>Category<select value={itemCategory} onChange={e => setItemCategory(e.target.value)}>{CATEGORIES.slice(1).map(cat => <option key={cat}>{cat}</option>)}</select></label></div>
                <label>Description<textarea value={itemDescription} onChange={e => setItemDescription(e.target.value)} placeholder="Describe the condition and any important details…" rows="3" /></label>
                <label className="upload-label" htmlFor="product-image"><span className="upload-icon">＋</span><span><strong>{itemImage ? itemImage.name : "Add product photos"}</strong><small>{itemImage ? "Image selected — ready to upload" : "Choose a clear image from your device"}</small></span><span className="upload-action">Browse</span></label><input id="product-image" className="file-input" type="file" accept="image/*" onChange={e => setItemImage(e.target.files?.[0] || null)} />
                <button className="button button-primary button-full" type="submit" disabled={uploading}>{uploading ? "Uploading your listing…" : "Publish listing"} <span>↗</span></button>
                <p className="form-footnote">By publishing, you agree to trade responsibly and follow the campus safety guidelines.</p>
              </form>
            </section>
          </>
        )}
      </main>
      <footer className="site-footer"><a className="brand-lockup" href="#top"><div className="brand-mark">S</div><span>sage<span className="brand-light">uniKart</span></span></a><span>Campus commerce, made more connected.</span><span>© {new Date().getFullYear()} Sage UniKart</span></footer>
      {selectedImage && <div className="image-modal" onClick={() => setSelectedImage(null)}><button aria-label="Close image">×</button><img src={selectedImage} alt="Product preview" /></div>}
      {notice && <div className="toast">{notice}</div>}
      <nav className="mobile-bottom-nav"><button className={view === "home" ? "mobile-active" : ""} onClick={() => setView("home")}><span>⌂</span>Home</button><button onClick={() => { setView("home"); document.getElementById("marketplace")?.scrollIntoView({ behavior: "smooth" }); }}><span>⌕</span>Explore</button><button onClick={() => { setView("home"); document.querySelector(".sell-section")?.scrollIntoView({ behavior: "smooth" }); }}><span>＋</span>Sell</button><button onClick={() => setShowWishlistOnly(!showWishlistOnly)}><span>♡</span>Saved</button></nav>
    </div>
  );
}

export default App;
