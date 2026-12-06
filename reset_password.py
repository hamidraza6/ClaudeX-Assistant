import sqlite3
import hashlib

def hash_password(password):
    return hashlib.sha256(password.encode()).hexdigest()

def reset_password(username, new_password):
    """Reset password for a user"""
    conn = sqlite3.connect('users.db')
    c = conn.cursor()
    
    # Check if user exists
    c.execute("SELECT username FROM users WHERE username=?", (username,))
    if not c.fetchone():
        print(f"❌ User '{username}' not found!")
        conn.close()
        return False
    
    # Update password
    new_hash = hash_password(new_password)
    c.execute("UPDATE users SET password_hash=? WHERE username=?", (new_hash, username))
    conn.commit()
    conn.close()
    
    print(f"✅ Password updated successfully for user '{username}'")
    return True

def list_users():
    """List all registered users"""
    conn = sqlite3.connect('users.db')
    c = conn.cursor()
    c.execute("SELECT username, email FROM users")
    users = c.fetchall()
    conn.close()
    
    if not users:
        print("No users found in database.")
        return
    
    print("\n📋 Registered Users:")
    print("-" * 40)
    for username, email in users:
        print(f"Username: {username}")
        print(f"Email: {email}")
        print("-" * 40)

def verify_login(username, password):
    """Verify if username and password are correct"""
    conn = sqlite3.connect('users.db')
    c = conn.cursor()
    c.execute("SELECT password_hash FROM users WHERE username=?", (username,))
    row = c.fetchone()
    conn.close()
    
    if not row:
        print(f"❌ User '{username}' not found!")
        return False
    
    if row[0] == hash_password(password):
        print(f"✅ Login successful for '{username}'!")
        return True
    else:
        print(f"❌ Incorrect password for '{username}'!")
        return False

if __name__ == "__main__":
    print("=" * 50)
    print("🔐 Emily AI - User Management Tool")
    print("=" * 50)
    
    while True:
        print("\nOptions:")
        print("1. List all users")
        print("2. Verify login credentials")
        print("3. Reset password")
        print("4. Exit")
        
        choice = input("\nEnter your choice (1-4): ").strip()
        
        if choice == "1":
            list_users()
        
        elif choice == "2":
            username = input("Enter username: ").strip()
            password = input("Enter password: ").strip()
            verify_login(username, password)
        
        elif choice == "3":
            username = input("Enter username: ").strip()
            new_password = input("Enter new password: ").strip()
            reset_password(username, new_password)
        
        elif choice == "4":
            print("\n👋 Goodbye!")
            break
        
        else:
            print("❌ Invalid choice. Please try again.")
